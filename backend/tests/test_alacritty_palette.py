from pathlib import Path

from tmux_dashboard.alacritty_palette import load_alacritty_palette


def test_palette_merges_alacritty_imports_in_order(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("HOME", str(tmp_path))
    theme = tmp_path / "theme.toml"
    theme.write_text(
        '[colors.primary]\nforeground = "0xa9b1d6"\nbackground = "#1a1b26"\n'
        '[colors.normal]\nred = "#ff0000"\nblue = "#1111ff"\n'
        '[colors.bright]\nred = "#ff7a93"\n',
    )
    (tmp_path / "later.toml").write_text('[colors.normal]\nred = "#880000"\nblue = "#2222ff"\n')
    config = tmp_path / "alacritty.toml"
    config.write_text(
        '[general]\nimport = ["~/theme.toml", "./later.toml", "absent.toml"]\n'
        '[colors.primary]\nbackground = "#242C43"\n'
        '[colors.normal]\nred = "#FF8787"\n',
    )

    before = {path: path.read_bytes() for path in tmp_path.iterdir()}
    palette = load_alacritty_palette(config)

    assert palette is not None
    assert palette["foreground"] == "#a9b1d6"
    assert palette["background"] == "#242c43"
    assert palette["ansi"][0] == "#181818"
    assert palette["ansi"][1] == "#ff8787"
    assert palette["ansi"][4] == "#2222ff"
    assert palette["ansi"][9] == "#ff7a93"
    assert {path: path.read_bytes() for path in tmp_path.iterdir()} == before


def test_palette_unavailable_when_config_is_missing_or_invalid(tmp_path: Path) -> None:
    config = tmp_path / "alacritty.toml"
    config.write_text('[colors.primary]\nbackground = "invalid"\n')
    cycle = tmp_path / "cycle.toml"
    cycle.write_text('[general]\nimport = ["cycle.toml"]\n')

    assert load_alacritty_palette(config) is None
    assert load_alacritty_palette(cycle) is None
    assert load_alacritty_palette(tmp_path / "missing.toml") is None


def test_empty_configuration_uses_alacritty_defaults(tmp_path: Path) -> None:
    config = tmp_path / "alacritty.toml"
    config.touch()

    assert load_alacritty_palette(config) == {
        "foreground": "#d8d8d8",
        "background": "#181818",
        "ansi": [
            "#181818", "#ac4242", "#90a959", "#f4bf75", "#6a9fb5", "#aa759f", "#75b5aa", "#d8d8d8",
            "#6b6b6b", "#c55555", "#aac474", "#feca88", "#82b8c8", "#c28cb8", "#93d3c3", "#f8f8f8",
        ],
    }
