import { toHttpHref } from "./terminal-links";

type TerminalStyle = {
  color?: string;
  backgroundColor?: string;
};

export type TerminalText = {
  offset: number;
  text: string;
  style: TerminalStyle;
  href?: string;
};

export type TerminalPalette = {
  foreground: string;
  background: string;
  ansi: string[];
};

const standardAnsi = [
  "#000000", "#cd0000", "#00cd00", "#cdcd00", "#0000ee", "#cd00cd", "#00cdcd", "#e5e5e5",
  "#7f7f7f", "#ff0000", "#00ff00", "#ffff00", "#5c5cff", "#ff00ff", "#00ffff", "#ffffff",
];

// tmux capture-pane -e emits CSI, OSC (OSC 8 carries hyperlink targets) and SO/SI around
// line-drawing characters. Anything not matched here is shown as text (#129).
const CONTROL_PATTERN =
  /\x1b\[(?<params>[0-?]*)(?<intermediate>[ -/]*)(?<final>[@-~])|\x1b\]8;[^;\x07\x1b]*;(?<target>[^\x07\x1b]*)(?:\x07|\x1b\\)|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x0e\x0f]/g;

export function terminalDefaults(palette?: TerminalPalette) {
  return {
    color: palette?.foreground ?? "#e5e5e5",
    backgroundColor: palette?.background ?? "#000000",
  };
}

function rgb(red: number, green: number, blue: number): string {
  return `rgb(${red}, ${green}, ${blue})`;
}

function indexedColor(index: number, palette?: TerminalPalette): string | undefined {
  if (!isByte(index)) return undefined;
  if (index < standardAnsi.length) return palette?.ansi[index] ?? standardAnsi[index];
  if (index >= 232) {
    const gray = 8 + (index - 232) * 10;
    return rgb(gray, gray, gray);
  }
  const cube = [0, 95, 135, 175, 215, 255];
  const offset = index - 16;
  return rgb(cube[Math.floor(offset / 36)], cube[Math.floor(offset / 6) % 6], cube[offset % 6]);
}

function isByte(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 255;
}

export function parseTerminalColors(output: string, palette?: TerminalPalette): TerminalText[] {
  const defaults = terminalDefaults(palette);
  const segments: TerminalText[] = [];
  let color: string | undefined;
  let backgroundColor: string | undefined;
  let reverse = false;
  let href: string | undefined;
  let offset = 0;

  function appendText(end: number) {
    if (end <= offset) return;
    const style = reverse
      ? { color: backgroundColor ?? defaults.backgroundColor, backgroundColor: color ?? defaults.color }
      : { color, backgroundColor };
    segments.push({ offset, text: output.slice(offset, end), style, href });
  }

  for (const match of output.matchAll(CONTROL_PATTERN)) {
    appendText(match.index);
    offset = match.index + match[0].length;
    const { params = "", intermediate, final, target } = match.groups ?? {};
    if (target !== undefined) {
      // An empty target closes the link.
      href = toHttpHref(target);
      continue;
    }
    if (final !== "m" || intermediate || !/^[0-9;]*$/.test(params)) continue;

    // tmux emits semicolon-delimited SGR colors.
    const codes = params.split(";").map(Number);
    for (let index = 0; index < codes.length; index += 1) {
      const code = codes[index];
      if (code === 38 || code === 48 || code === 58) {
        const mode = codes[++index];
        let value: string | undefined;
        if (mode === 5) {
          value = indexedColor(codes[++index], palette);
        } else if (mode === 2) {
          const channels = codes.slice(index + 1, index + 4);
          index += 3;
          if (channels.length === 3 && channels.every(isByte)) {
            value = rgb(channels[0], channels[1], channels[2]);
          }
        }
        if (value !== undefined) {
          if (code === 38) color = value;
          else if (code === 48) backgroundColor = value;
        }
      } else if (code === 0) {
        color = undefined;
        backgroundColor = undefined;
        reverse = false;
      } else if (code === 7 || code === 27) {
        reverse = code === 7;
      } else if (code === 39) {
        color = undefined;
      } else if (code === 49) {
        backgroundColor = undefined;
      } else if (code >= 30 && code <= 37) {
        color = indexedColor(code - 30, palette);
      } else if (code >= 40 && code <= 47) {
        backgroundColor = indexedColor(code - 40, palette);
      } else if (code >= 90 && code <= 97) {
        color = indexedColor(code - 90 + 8, palette);
      } else if (code >= 100 && code <= 107) {
        backgroundColor = indexedColor(code - 100 + 8, palette);
      }
    }
  }
  appendText(output.length);
  return segments;
}
