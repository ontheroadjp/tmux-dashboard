"""Read the Alacritty colors used to render tmux pane output."""

from __future__ import annotations

import logging
import re
from functools import lru_cache
from pathlib import Path
from typing import TypedDict

try:
    import tomllib
except ModuleNotFoundError:
    import tomli as tomllib


logger = logging.getLogger(__name__)
ANSI_NAMES = ("black", "red", "green", "yellow", "blue", "magenta", "cyan", "white")
# Built-in primary, normal and bright colors from the Alacritty manual.
# https://alacritty.org/config-alacritty.html#colors
DEFAULT_FOREGROUND = "#d8d8d8"
DEFAULT_BACKGROUND = "#181818"
DEFAULT_ANSI = (
    "#181818", "#ac4242", "#90a959", "#f4bf75", "#6a9fb5", "#aa759f", "#75b5aa", "#d8d8d8",
    "#6b6b6b", "#c55555", "#aac474", "#feca88", "#82b8c8", "#c28cb8", "#93d3c3", "#f8f8f8",
)
COLOR = re.compile(r"(?:#|0x)([0-9a-f]{6})", re.IGNORECASE)


class PanePalette(TypedDict):
    foreground: str
    background: str
    ansi: list[str]


def _read_colors(path: Path, parents: tuple[Path, ...] = ()) -> dict[tuple[str, str], str]:
    resolved = path.expanduser().resolve()
    if resolved in parents or len(parents) >= 32:
        raise ValueError("cyclic or excessively nested imports")

    with resolved.open("rb") as config_file:
        config = tomllib.load(config_file)

    general = config.get("general", {})
    if not isinstance(general, dict):
        raise ValueError("invalid general table")
    imports = general.get("import", config.get("import", []))
    if not isinstance(imports, list) or not all(isinstance(item, str) for item in imports):
        raise ValueError("invalid import list")

    colors: dict[tuple[str, str], str] = {}
    for name in imports:
        imported = resolved.parent / Path(name).expanduser()
        try:
            colors.update(_read_colors(imported, (*parents, resolved)))
        except FileNotFoundError:
            # Alacritty skips absent imports.
            continue

    tables = config.get("colors", {})
    if not isinstance(tables, dict):
        raise ValueError("invalid colors table")
    for group, keys in (("primary", ("foreground", "background")), ("normal", ANSI_NAMES), ("bright", ANSI_NAMES)):
        entries = tables.get(group, {})
        if not isinstance(entries, dict):
            raise ValueError("invalid color group")
        for key in keys:
            if key not in entries:
                continue
            value = entries[key]
            match = COLOR.fullmatch(value) if isinstance(value, str) else None
            if match is None:
                raise ValueError("invalid RGB color")
            colors[group, key] = f"#{match[1].lower()}"
    return colors


@lru_cache(maxsize=8)
def load_alacritty_palette(path: Path) -> PanePalette | None:
    try:
        colors = _read_colors(path)
    except (OSError, ValueError, RuntimeError):
        logger.warning("Alacritty palette unavailable; using standard pane colors")
        return None

    slots = [(group, name) for group in ("normal", "bright") for name in ANSI_NAMES]
    return {
        "foreground": colors.get(("primary", "foreground"), DEFAULT_FOREGROUND),
        "background": colors.get(("primary", "background"), DEFAULT_BACKGROUND),
        "ansi": [colors.get(slot, default) for slot, default in zip(slots, DEFAULT_ANSI)],
    }
