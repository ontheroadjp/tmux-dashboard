from __future__ import annotations

import os

from tmux_dashboard.directories import (
    DIRECTORY_NOT_FOUND_CODE,
    DIRECTORY_UNREADABLE_CODE,
    INVALID_PATH_CODE,
    NOT_A_DIRECTORY_CODE,
    PERMISSION_DENIED_CODE,
    list_directories,
    parse_include_hidden,
)


def test_parse_include_hidden_accepts_truthy_values():
    assert parse_include_hidden("1") is True
    assert parse_include_hidden("true") is True
    assert parse_include_hidden("TRUE") is True
    assert parse_include_hidden("yes") is True
    assert parse_include_hidden("0") is False
    assert parse_include_hidden("false") is False
    assert parse_include_hidden("") is False
    assert parse_include_hidden(None) is False


def test_list_directories_returns_sorted_subdirectories_only(tmp_path):
    (tmp_path / "zeta").mkdir()
    (tmp_path / "Alpha").mkdir()
    (tmp_path / "beta").mkdir()
    (tmp_path / ".hidden").mkdir()
    (tmp_path / "file.txt").write_text("hello", encoding="utf-8")

    body, status = list_directories(str(tmp_path))

    assert status == 200
    assert body == {
        "ok": True,
        "path": str(tmp_path),
        "parent": str(tmp_path.parent),
        "directories": [
            {"name": "Alpha", "path": str(tmp_path / "Alpha")},
            {"name": "beta", "path": str(tmp_path / "beta")},
            {"name": "zeta", "path": str(tmp_path / "zeta")},
        ],
    }


def test_list_directories_includes_hidden_when_requested(tmp_path):
    (tmp_path / ".git").mkdir()
    (tmp_path / ".env").write_text("secret=1", encoding="utf-8")
    (tmp_path / "src").mkdir()

    body, status = list_directories(str(tmp_path), include_hidden=True)

    assert status == 200
    assert body["directories"] == [
        {"name": ".git", "path": str(tmp_path / ".git")},
        {"name": "src", "path": str(tmp_path / "src")},
    ]


def test_list_directories_supports_root_and_parent_traversal(tmp_path):
    child = tmp_path / "child"
    child.mkdir()

    normalized_body, normalized_status = list_directories(f"{child}/..")
    assert normalized_status == 200
    assert normalized_body["path"] == str(tmp_path)

    root_body, root_status = list_directories("/")
    assert root_status == 200
    assert root_body["path"] == "/"
    assert root_body["parent"] is None
    assert isinstance(root_body["directories"], list)


def test_list_directories_defaults_to_home_when_path_omitted(tmp_path, monkeypatch):
    (tmp_path / "projects").mkdir()
    monkeypatch.setenv("HOME", str(tmp_path))

    body, status = list_directories(None)

    assert status == 200
    assert body["path"] == str(tmp_path)
    assert body["directories"] == [{"name": "projects", "path": str(tmp_path / "projects")}]


def test_list_directories_skips_broken_symlinks(tmp_path):
    (tmp_path / "valid").mkdir()
    os.symlink(str(tmp_path / "missing_target"), str(tmp_path / "broken_link"))

    body, status = list_directories(str(tmp_path))

    assert status == 200
    assert body["directories"] == [{"name": "valid", "path": str(tmp_path / "valid")}]


def test_list_directories_rejects_invalid_paths():
    rel_body, rel_status = list_directories("relative/path")
    assert rel_status == 400
    assert rel_body == {"ok": False, "error": "invalid path", "code": INVALID_PATH_CODE}

    nul_body, nul_status = list_directories("/tmp/\x00bad")
    assert nul_status == 400
    assert nul_body == {"ok": False, "error": "invalid path", "code": INVALID_PATH_CODE}


def test_list_directories_handles_not_found_and_not_a_directory(tmp_path):
    missing_body, missing_status = list_directories(str(tmp_path / "does-not-exist"))
    assert missing_status == 404
    assert missing_body == {
        "ok": False,
        "error": "directory not found",
        "code": DIRECTORY_NOT_FOUND_CODE,
    }

    file_path = tmp_path / "note.txt"
    file_path.write_text("hi", encoding="utf-8")
    file_body, file_status = list_directories(str(file_path))
    assert file_status == 400
    assert file_body == {
        "ok": False,
        "error": "path is not a directory",
        "code": NOT_A_DIRECTORY_CODE,
    }


def test_list_directories_sanitizes_permission_and_os_errors(monkeypatch, tmp_path):
    def raise_permission(_path):
        raise PermissionError("sensitive /etc/secret details")

    monkeypatch.setattr(os, "scandir", raise_permission)
    perm_body, perm_status = list_directories(str(tmp_path))
    assert perm_status == 403
    assert perm_body == {
        "ok": False,
        "error": "permission denied",
        "code": PERMISSION_DENIED_CODE,
    }

    def raise_os_error(_path):
        raise OSError("internal kernel detail")

    monkeypatch.setattr(os, "scandir", raise_os_error)
    os_body, os_status = list_directories(str(tmp_path))
    assert os_status == 400
    assert os_body == {
        "ok": False,
        "error": "unable to read directory",
        "code": DIRECTORY_UNREADABLE_CODE,
    }
