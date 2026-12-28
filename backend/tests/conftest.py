import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
import os
from typing import Callable, Dict, Iterator, List

import pytest


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("DASHBOARD_AUTH_USER", "test-user")
os.environ.setdefault("DASHBOARD_AUTH_PASSWORD", "test-password")


@pytest.fixture(autouse=True)
def _auth_env_defaults(monkeypatch):
    monkeypatch.setenv("DASHBOARD_AUTH_USER", "test-user")
    monkeypatch.setenv("DASHBOARD_AUTH_PASSWORD", "test-password")


@pytest.fixture
def isolated_tmux(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[Callable[[List[str]], Dict[str, object]]]:
    """Run dashboard actions on a throwaway tmux server and yield its command runner.

    The server starts with the first `new-session` and is killed after the test.
    """
    if shutil.which("tmux") is None:
        pytest.skip("tmux is not installed")

    from tmux_dashboard import actions

    monkeypatch.delenv("TMUX", raising=False)
    monkeypatch.delenv("TMUX_PANE", raising=False)
    monkeypatch.setenv("SHELL", "/bin/sh")
    run_tmux = actions._run_tmux

    # Not tmp_path: its long name can exceed the length limit of a unix socket path.
    with tempfile.TemporaryDirectory(prefix="tmux-test-") as socket_dir:
        socket_path = f"{socket_dir}/s"

        # An explicit -S, unlike TMUX_TMPDIR, can never fall back to the user's own server.
        def run_isolated(args: List[str]) -> Dict[str, object]:
            return run_tmux(["-S", socket_path, "-f", "/dev/null", *args])

        monkeypatch.setattr(actions, "_run_tmux", run_isolated)
        try:
            yield run_isolated
        finally:
            # Fails harmlessly when the test ended before a server was started.
            subprocess.run(
                ["tmux", "-S", socket_path, "kill-server"],
                check=False,
                capture_output=True,
                timeout=5,
            )
