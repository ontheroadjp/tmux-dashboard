type TerminalStyle = {
  color?: string;
  backgroundColor?: string;
};

type TerminalText = {
  offset: number;
  text: string;
  style: TerminalStyle;
};

export type TerminalPalette = {
  foreground: string | null;
  background: string | null;
  ansi: (string | null)[];
};

const standardAnsi = [
  "#000000", "#cd0000", "#00cd00", "#cdcd00", "#0000ee", "#cd00cd", "#00cdcd", "#e5e5e5",
  "#7f7f7f", "#ff0000", "#00ff00", "#ffff00", "#5c5cff", "#ff00ff", "#00ffff", "#ffffff",
];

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
  let offset = 0;

  function appendText(end: number) {
    if (end <= offset) return;
    const style = reverse
      ? { color: backgroundColor ?? defaults.backgroundColor, backgroundColor: color ?? defaults.color }
      : { color, backgroundColor };
    segments.push({ offset, text: output.slice(offset, end), style });
  }

  // tmux capture-pane -e emits semicolon-delimited SGR colors.
  for (const match of output.matchAll(/\x1b\[([0-?]*)([ -/]*)([@-~])/g)) {
    appendText(match.index);
    offset = match.index + match[0].length;
    if (match[3] !== "m" || match[2] || !/^[0-9;]*$/.test(match[1])) continue;

    const codes = match[1].split(";").map(Number);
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
