import { memo } from "react";
import { parseTerminalColors, type TerminalPalette } from "../../../lib/terminal-colors";
import { linkifyTerminalText, type LineBreaks } from "../../../lib/terminal-links";

type TerminalOutputProps = LineBreaks & {
  loaded: boolean;
  output?: string;
  outputAnsi?: string;
  palette?: TerminalPalette;
  turns: number[];
};

// Parsing the output is expensive, so edits to the draft must not repeat it (#160). Comparing by
// reference is enough: an unchanged poll returns the same detail object (#93).
export const TerminalOutput = memo(function TerminalOutput({
  loaded, output, outputAnsi, palette, softWraps, fullLines, turns,
}: TerminalOutputProps) {
  if (!loaded) return "loading...";
  const breaks = { softWraps, fullLines };
  if (outputAnsi) return renderTerminalOutput(outputAnsi, breaks, turns, palette);
  return output ? renderTerminalOutput(output, breaks, turns) : "(empty)";
});

function renderTerminalOutput(output: string, breaks: LineBreaks, turns: number[], palette?: TerminalPalette) {
  let next = 0;
  return linkifyTerminalText(parseTerminalColors(output, palette), breaks).flatMap((segment) => {
    const parts = [];
    let start = segment.offset;
    const end = start + segment.text.length;
    while (start < end) {
      const marked = turns[next] === start;
      if (marked) next++;
      const stop = Math.min(end, turns[next] ?? end);
      const offset = start;
      if (marked) {
        parts.push(
          <span key={`turn-${offset}`} style={{ position: "relative" }}>
            <span data-turn-marker aria-hidden="true" style={{
              position: "absolute", left: -9, top: 0, height: "1em", width: 4,
              background: "currentColor", pointerEvents: "none", userSelect: "none",
            }} />
          </span>
        );
      }
      parts.push(renderSegment({ ...segment, offset, text: segment.text.slice(start - segment.offset, stop - segment.offset) }));
      start = stop;
    }
    return parts;
  });
}

function renderSegment({ href, offset, text, style }: ReturnType<typeof linkifyTerminalText>[number]) {
  return (
    href ? (
      <a
        key={offset}
        href={href}
        // The target can differ from the visible text, so expose it on hover.
        title={href}
        target="_blank"
        rel="noopener noreferrer"
        style={{ ...style, color: style.color ?? "inherit", textDecoration: "underline" }}
      >
        {text}
      </a>
    ) : (
      <span key={offset} style={style}>{text}</span>
    )
  );
}
