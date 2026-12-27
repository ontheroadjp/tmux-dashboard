import type { TerminalText } from "./terminal-colors";

// ASCII URL characters only, so adjacent Japanese text and punctuation end the URL.
const URL_PATTERN = /https?:\/\/[\w\-.~:/?#[\]@!$&'()*+,;=%]+/gi;
const TRAILING_PUNCTUATION = ".,:;!?'*";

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

function linkifyRun(run: TerminalText[]): TerminalText[] {
  const text = run.map((segment) => segment.text).join("");
  const links = Array.from(text.matchAll(URL_PATTERN), (match) => {
    const url = trimUrl(match[0]);
    return { start: match.index, end: match.index + url.length, href: toHttpHref(url) };
  }).filter(({ href }) => href !== undefined);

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
export function linkifyTerminalText(segments: TerminalText[]): TerminalText[] {
  const result: TerminalText[] = [];
  let run: TerminalText[] = [];
  for (const segment of segments) {
    if (segment.href === undefined) {
      run.push(segment);
      continue;
    }
    // An OSC 8 link has its own target, so its text must not extend a neighboring URL.
    result.push(...linkifyRun(run), segment);
    run = [];
  }
  result.push(...linkifyRun(run));
  return result;
}
