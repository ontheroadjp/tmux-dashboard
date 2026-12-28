from __future__ import annotations

from contextlib import contextmanager
import errno
import fcntl
import os
from pathlib import Path
import pty
import select
import shutil
import struct
import subprocess
import sys
import tempfile
import termios
import time
from typing import Callable, Dict, Iterator, List

import pytest


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("DASHBOARD_AUTH_USER", "test-user")
os.environ.setdefault("DASHBOARD_AUTH_PASSWORD", "test-password")

DOCKERENV_PATH = Path("/.dockerenv")
PTY_ROWS = 24
PTY_COLS = 80
CLIENT_ATTACH_TIMEOUT_SEC = 5.0
CLIENT_POLL_INTERVAL_SEC = 0.05
CLIENT_EXIT_TIMEOUT_SEC = 2.0


def _is_real_tmux_allowed() -> bool:
    # Real-tmux tests may run only inside a container or on GitHub Actions so local runs
    # outside a container never start or touch tmux (#137). Generic CI and custom opt-in
    # variables are intentionally ignored so local shells cannot disable this guard by accident.
    return DOCKERENV_PATH.exists() or os.environ.get("GITHUB_ACTIONS") == "true"


class _IsolatedSubprocess:
    """Proxy for collectors.subprocess that routes only tmux commands to the isolated socket."""

    def __init__(self, socket_path: str) -> None:
        self._socket_path = socket_path
        self._real_run = subprocess.run

    def run(
        self,
        args: List[str] | tuple[str, ...],
        *popenargs: object,
        **kwargs: object,
    ) -> subprocess.CompletedProcess[str]:
        command: List[str] | tuple[str, ...] = args
        if command and command[0] == "tmux":
            command = ["tmux", "-S", self._socket_path, "-f", "/dev/null", *command[1:]]
        return self._real_run(command, *popenargs, **kwargs)

    def __getattr__(self, name: str) -> object:
        return getattr(subprocess, name)


class IsolatedTmux:
    """Callable runner and PTY client lifecycle helper for a throwaway tmux server."""

    def __init__(
        self,
        socket_path: str,
        run_tmux: Callable[[List[str]], Dict[str, object]],
    ) -> None:
        self.socket_path = socket_path
        self._run_tmux = run_tmux

    def __call__(self, args: List[str]) -> Dict[str, object]:
        # An explicit -S, unlike TMUX_TMPDIR, can never fall back to the user's own server.
        return self._run_tmux(["-S", self.socket_path, "-f", "/dev/null", *args])

    @staticmethod
    def _drain_fd(fd: int, chunks: List[bytes]) -> None:
        while True:
            ready, _, _ = select.select([fd], [], [], 0)
            if not ready:
                break
            try:
                data = os.read(fd, 4096)
            except OSError as exc:
                if exc.errno == errno.EIO:
                    # Linux PTY master raises EIO once the slave side closes.
                    break
                raise
            if not data:
                break
            chunks.append(data)

    @contextmanager
    def attach_client(self, session_name: str) -> Iterator[subprocess.Popen[bytes]]:
        master_fd, slave_fd = pty.openpty()
        proc: subprocess.Popen[bytes] | None = None
        output_chunks: List[bytes] = []
        try:
            fcntl.ioctl(
                slave_fd,
                termios.TIOCSWINSZ,
                struct.pack("HHHH", PTY_ROWS, PTY_COLS, 0, 0),
            )
            env = {k: v for k, v in os.environ.items() if k not in ("TMUX", "TMUX_PANE")}
            env["TERM"] = "xterm-256color"
            env["SHELL"] = "/bin/sh"
            proc = subprocess.Popen(
                [
                    "tmux",
                    "-S",
                    self.socket_path,
                    "-f",
                    "/dev/null",
                    "attach-session",
                    "-t",
                    f"={session_name}",
                ],
                stdin=slave_fd,
                stdout=slave_fd,
                stderr=slave_fd,
                start_new_session=True,
                env=env,
            )
            os.close(slave_fd)
            slave_fd = -1

            deadline = time.monotonic() + CLIENT_ATTACH_TIMEOUT_SEC
            while time.monotonic() < deadline:
                self._drain_fd(master_fd, output_chunks)
                clients = self(["list-clients", "-F", "#{client_session}"])
                if clients.get("ok") and str(clients.get("stdout", "")).strip():
                    break
                if proc.poll() is not None:
                    self._drain_fd(master_fd, output_chunks)
                    captured = b"".join(output_chunks).decode("utf-8", errors="replace")
                    raise AssertionError(
                        f"tmux attach-session exited early (rc={proc.returncode}): {captured}"
                    )
                time.sleep(CLIENT_POLL_INTERVAL_SEC)
            else:
                self._drain_fd(master_fd, output_chunks)
                captured = b"".join(output_chunks).decode("utf-8", errors="replace")
                raise AssertionError(f"timed out waiting for tmux client to attach: {captured}")

            yield proc
        finally:
            if slave_fd >= 0:
                os.close(slave_fd)
            if proc is not None and proc.poll() is None:
                self._drain_fd(master_fd, output_chunks)
                self(["detach-client"])
                try:
                    proc.wait(timeout=CLIENT_EXIT_TIMEOUT_SEC)
                except subprocess.TimeoutExpired:
                    proc.terminate()
                    try:
                        proc.wait(timeout=CLIENT_EXIT_TIMEOUT_SEC)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait(timeout=CLIENT_EXIT_TIMEOUT_SEC)
            os.close(master_fd)


@pytest.fixture(autouse=True)
def _auth_env_defaults(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path_factory: pytest.TempPathFactory,
) -> None:
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "test-user")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "test-password")
    # Guard against unmocked tmux calls reaching the user's default server (#137).
    monkeypatch.delenv("TMUX", raising=False)
    monkeypatch.delenv("TMUX_PANE", raising=False)
    empty_tmux_tmpdir = tmp_path_factory.mktemp("tmux-tmpdir")
    monkeypatch.setenv("TMUX_TMPDIR", str(empty_tmux_tmpdir))


@pytest.fixture
def isolated_tmux(monkeypatch: pytest.MonkeyPatch) -> Iterator[IsolatedTmux]:
    """Run dashboard actions and collectors on a throwaway tmux server.

    The server starts with the first `new-session` and is killed after the test.
    """
    if not _is_real_tmux_allowed():
        pytest.skip("real-tmux tests run only in a container or GitHub Actions")
    if shutil.which("tmux") is None:
        pytest.skip("tmux is not installed")

    from tmux_dashboard import actions, collectors

    monkeypatch.delenv("TMUX", raising=False)
    monkeypatch.delenv("TMUX_PANE", raising=False)
    monkeypatch.setenv("SHELL", "/bin/sh")
    run_tmux = actions._run_tmux

    # Not tmp_path: its long name can exceed the length limit of a unix socket path.
    with tempfile.TemporaryDirectory(prefix="tmux-test-") as socket_dir:
        socket_path = f"{socket_dir}/s"
        runner = IsolatedTmux(socket_path, run_tmux)

        monkeypatch.setattr(actions, "_run_tmux", runner)
        monkeypatch.setattr(collectors, "subprocess", _IsolatedSubprocess(socket_path))
        try:
            yield runner
        finally:
            # Fails harmlessly when the test ended before a server was started.
            subprocess.run(
                ["tmux", "-S", socket_path, "kill-server"],
                check=False,
                capture_output=True,
                timeout=5,
            )
