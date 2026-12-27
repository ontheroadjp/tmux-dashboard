import type { TerminalText } from "./terminal-colors";

// ASCII URL characters only, so adjacent Japanese text and punctuation end the URL.
const URL_CHARACTERS = String.raw`[\w\-.~:/?#[\]@!$&'()*+,;=%]+`;
const URL_PATTERN = new RegExp(`https?://${URL_CHARACTERS}`, "gi");
const INDENTED_CONTINUATION = new RegExp(`^( +)(?!https?://)(${URL_CHARACTERS})`, "i");
const TRAILING_PUNCTUATION = ".,:;!?'*";

/** 0-based line numbers of the pane output, reported by the backend. */
export type LineBreaks = {
  /** Lines the terminal wrapped, so the next line continues them directly. */
  softWraps?: number[];
  /** Lines an application ended exactly at the right edge of the pane. */
  fullLines?: number[];
};

type LineBreakSets = { softWraps: ReadonlySet<number>; fullLines: ReadonlySet<number> };

/** A line before the terminal wrapped it. Each row maps a text index to an offset in the run. */
type LogicalLine = {
  text: string;
  rows: { index: number; offset: number }[];
  lastLine: number;
};

type LinePart = { line: LogicalLine; start: number; end: number };

type Link = { start: number; end: number; href: string };

/** Pane output is untrusted, so every link target must pass through here. */
export function toHttpHref(target: string): string | undefined {
  if (!/^https?:\/\//i.test(target)) return undefined;
  try {
    return new URL(target).href;
  } catch {
    // An unparsable target is expected in arbitrary output; it stays plain text.
    return undefined;
  }
}

function hasUnmatchedClose(text: string, open: string, close: string): boolean {
  return text.endsWith(close) && text.split(close).length > text.split(open).length;
}

function trimUrl(candidate: string): string {
  let url = candidate;
  while (
    TRAILING_PUNCTUATION.includes(url.slice(-1))
    || hasUnmatchedClose(url, "(", ")")
    || hasUnmatchedClose(url, "[", "]")
  ) {
    url = url.slice(0, -1);
  }
  return url;
}

function toLogicalLines(text: string, firstLine: number, softWraps: ReadonlySet<number>): LogicalLine[] {
  const lines: LogicalLine[] = [];
  let offset = 0;
  text.split("\n").forEach((row, index) => {
    const lineNumber = firstLine + index;
    const previous = lines[lines.length - 1];
    if (previous && softWraps.has(lineNumber - 1)) {
      previous.rows.push({ index: previous.text.length, offset });
      previous.text += row;
      previous.lastLine = lineNumber;
    } else {
      lines.push({ text: row, rows: [{ index: 0, offset }], lastLine: lineNumber });
    }
    offset += row.length + 1;
  });
  return lines;
}

/**
 * Finds the rest of a URL that an application broke at the right edge. An unrelated word or path
 * looks the same as the rest of a URL, and opening a wrong URL is worse than opening part of one,
 * so only a query string or percent-encoding counts as a continuation (#131).
 */
function findContinuation(url: string, line: LogicalLine): LinePart | undefined {
  const match = INDENTED_CONTINUATION.exec(line.text);
  if (!match || trimUrl(url) !== url) return undefined;
  const [matched, indent, rest] = match;
  const continuesUrl = /^[?&][\w\-.~%[\]]+=/.test(rest)
    || /%[0-9a-f]{2}/i.test(rest)
    || (url.includes("?") && /[=&]/.test(rest));
  return continuesUrl ? { line, start: indent.length, end: matched.length } : undefined;
}

/** Converts part of a logical line to run offsets, one range per displayed row. */
function toRunRanges({ line, start, end }: LinePart): { start: number; end: number }[] {
  return line.rows.flatMap((row, index) => {
    const rowEnd = line.rows[index + 1]?.index ?? line.text.length;
    const from = Math.max(start, row.index);
    const to = Math.min(end, rowEnd);
    const shift = row.offset - row.index;
    return from < to ? [{ start: from + shift, end: to + shift }] : [];
  });
}

function findLinks(text: string, firstLine: number, { softWraps, fullLines }: LineBreakSets): Link[] {
  const lines = toLogicalLines(text, firstLine, softWraps);
  const continuationEnds = new Map<LogicalLine, number>();

  return lines.flatMap((line, lineIndex) =>
    Array.from(line.text.matchAll(URL_PATTERN)).flatMap((match) => {
      // A URL inside the query of a continued URL already belongs to that link.
      if (match.index < (continuationEnds.get(line) ?? 0)) return [];

      let url = match[0];
      let last: LinePart = { line, start: match.index, end: match.index + url.length };
      const parts = [last];
      for (const next of lines.slice(lineIndex + 1)) {
        if (last.end < last.line.text.length || !fullLines.has(last.line.lastLine)) break;
        const continuation = findContinuation(url, next);
        if (!continuation) break;
        url += next.text.slice(continuation.start, continuation.end);
        parts.push(continuation);
        continuationEnds.set(next, continuation.end);
        last = continuation;
      }

      const trimmed = trimUrl(url);
      const href = toHttpHref(trimmed);
      if (href === undefined) return [];
      last.end -= url.length - trimmed.length;
      return parts.flatMap(toRunRanges).map((range) => ({ ...range, href }));
    })
  );
}

function linkifyRun(run: TerminalText[], firstLine: number, breaks: LineBreakSets): TerminalText[] {
  const links = findLinks(run.map((segment) => segment.text).join(""), firstLine, breaks);

  let runOffset = 0;
  return run.flatMap((segment) => {
    const segmentStart = runOffset;
    const segmentEnd = segmentStart + segment.text.length;
    runOffset = segmentEnd;

    const pieces: TerminalText[] = [];
    function append(start: number, end: number, href?: string) {
      if (end <= start) return;
      const from = start - segmentStart;
      pieces.push({
        ...segment,
        offset: segment.offset + from,
        text: segment.text.slice(from, end - segmentStart),
        href,
      });
    }

    let position = segmentStart;
    for (const { start, end, href } of links) {
      if (end <= segmentStart || start >= segmentEnd) continue;
      const linkStart = Math.max(start, segmentStart);
      const linkEnd = Math.min(end, segmentEnd);
      append(position, linkStart);
      append(linkStart, linkEnd, href);
      position = linkEnd;
    }
    append(position, segmentEnd);
    return pieces;
  });
}

/** Links visible http(s) URLs, including ones whose color changes partway through. */
export function linkifyTerminalText(segments: TerminalText[], breaks: LineBreaks = {}): TerminalText[] {
  const breakSets = { softWraps: new Set(breaks.softWraps), fullLines: new Set(breaks.fullLines) };
  const result: TerminalText[] = [];
  let run: TerminalText[] = [];
  let runLine = 0;
  let line = 0;
  for (const segment of segments) {
    line += segment.text.split("\n").length - 1;
    if (segment.href === undefined) {
      run.push(segment);
      continue;
    }
    // An OSC 8 link has its own target, so its text must not extend a neighboring URL.
    result.push(...linkifyRun(run, runLine, breakSets), segment);
    run = [];
    runLine = line;
  }
  result.push(...linkifyRun(run, runLine, breakSets));
  return result;
}
