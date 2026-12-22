from __future__ import annotations

import os

TRUE_QUERY_VALUES = frozenset({"1", "true", "yes"})

INVALID_PATH_CODE = "INVALID_PATH"
DIRECTORY_NOT_FOUND_CODE = "DIRECTORY_NOT_FOUND"
NOT_A_DIRECTORY_CODE = "NOT_A_DIRECTORY"
PERMISSION_DENIED_CODE = "PERMISSION_DENIED"
DIRECTORY_UNREADABLE_CODE = "DIRECTORY_UNREADABLE"


def parse_include_hidden(raw: str | None) -> bool:
    if raw is None:
        return False
    return raw.strip().lower() in TRUE_QUERY_VALUES


def _resolve_target_path(raw_path: str | None) -> str | None:
    if raw_path is None or raw_path == "":
        home = os.path.expanduser("~")
        candidate = home if home and os.path.isabs(home) else "/"
    else:
        if "\x00" in raw_path or not os.path.isabs(raw_path):
            return None
        candidate = raw_path

    normalized = os.path.normpath(candidate)
    # POSIX normpath preserves two leading slashes ("//foo"); collapse to single "/".
    if normalized.startswith("//"):
        normalized = "/" + normalized.lstrip("/")
    return normalized


def _error_response(error: str, code: str, status: int) -> tuple[dict[str, object], int]:
    return ({"ok": False, "error": error, "code": code}, status)


def list_directories(
    path: str | None = None,
    *,
    include_hidden: bool = False,
) -> tuple[dict[str, object], int]:
    target = _resolve_target_path(path)
    if target is None:
        return _error_response("invalid path", INVALID_PATH_CODE, 400)

    directories: list[dict[str, str]] = []
    try:
        with os.scandir(target) as entries:
            for entry in entries:
                if not include_hidden and entry.name.startswith("."):
                    continue
                try:
                    # Skip broken symlinks or unreadable entries instead of failing the whole listing.
                    is_dir = entry.is_dir(follow_symlinks=True)
                except OSError:
                    continue
                if not is_dir:
                    continue
                directories.append(
                    {
                        "name": entry.name,
                        "path": os.path.join(target, entry.name),
                    }
                )
    except FileNotFoundError:
        return _error_response("directory not found", DIRECTORY_NOT_FOUND_CODE, 404)
    except NotADirectoryError:
        return _error_response("path is not a directory", NOT_A_DIRECTORY_CODE, 400)
    except PermissionError:
        return _error_response("permission denied", PERMISSION_DENIED_CODE, 403)
    except OSError:
        return _error_response("unable to read directory", DIRECTORY_UNREADABLE_CODE, 400)

    directories.sort(key=lambda item: (item["name"].casefold(), item["name"]))
    parent: str | None = None if target == "/" else os.path.dirname(target)

    return (
        {
            "ok": True,
            "path": target,
            "parent": parent,
            "directories": directories,
        },
        200,
    )
