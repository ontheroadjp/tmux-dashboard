import { parseTerminalColors } from "./terminal-colors";

const RULE = /^─+\s*$/;

// The color renderer ignores intensity. Skip color arguments so RGB values
// and palette indices cannot be mistaken for SGR 2 (dim).
function updateDim(dim: boolean, controls: string): boolean {
  for (const match of controls.matchAll(/\x1b\[([\d;]*)m/g)) {
    const codes = match[1].split(";").map(Number);
    for (let i = 0; i < codes.length; i++) {
      const code = codes[i];
      if (code === 0 || code === 22) dim = false;
      if (code === 2) dim = true;
      if (code === 38 || code === 48 || code === 58) {
        if (codes[i + 1] === 2) i += 4;
        else if (codes[i + 1] === 5) i += 2;
      }
    }
  }
  return dim;
}

export function turnOffsets(output: string, softWraps: readonly number[] = []): number[] {
  const wraps = new Set(softWraps);
  const rows = [{ text: "", offset: 0, dim: false }];
  let end = 0;
  let dim = false;
  for (const segment of parseTerminalColors(output)) {
    dim = updateDim(dim, output.slice(end, segment.offset));
    end = segment.offset;
    for (const [index, part] of segment.text.split("\n").entries()) {
      if (index) {
        rows.push({ text: "", offset: 0, dim });
        end++;
      }
      const row = rows[rows.length - 1];
      if (!row.text) {
        row.offset = end;
        row.dim = dim;
      }
      row.text += part;
      end += part.length;
    }
  }

  // Without ANSI, only the last Codex prompt can stand in for the editor (#151).
  let editor = -1;
  if (!output.includes("\x1b")) {
    rows.forEach(({ text }, i) => {
      if (!wraps.has(i - 1) && /^›(?: |$)/.test(text)) editor = i;
    });
  }
  const sent = {
    "❯": () => true,
    "›": (i: number) => editor >= 0 ? i !== editor : rows[i].dim,
    ">": (i: number) => {
      if (!i || !RULE.test(rows[i - 1].text)) return false;
      // Antigravity encloses even a multiline draft between rules.
      for (let j = i + 1; j < rows.length && rows[j].text.trim(); j++) {
        if (RULE.test(rows[j].text)) return false;
      }
      return true;
    },
  };
  const offsets: number[] = [];
  rows.forEach(({ text, offset }, i) => {
    const symbol = text[0];
    if (wraps.has(i - 1) || !/^. \S/.test(text)) return;
    if ((symbol === "❯" || symbol === "›" || symbol === ">") && sent[symbol](i)) offsets.push(offset);
  });
  return offsets;
}

export function turnTarget(
  positions: readonly number[], current: number, direction: "next" | "previous", maximum: number
): number | null {
  let previous = null;
  for (const position of positions) {
    const top = Math.max(0, Math.min(maximum, Math.round(position)));
    if (direction === "next" && top > current + 0.5) return top;
    if (top < current - 0.5) previous = top;
  }
  return direction === "previous" ? previous : null;
}
