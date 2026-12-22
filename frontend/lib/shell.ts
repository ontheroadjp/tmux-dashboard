export const RECOGNIZED_SHELLS: ReadonlySet<string> = new Set([
  "zsh",
  "bash",
  "sh",
  "fish",
  "dash",
  "ksh",
  "tcsh",
  "csh",
  "ash",
]);

export function isRecognizedShell(command: string | null | undefined): boolean {
  const trimmed = (command ?? "").trim();
  if (!trimmed) {
    return false;
  }
  const withoutLoginPrefix = trimmed.startsWith("-") ? trimmed.slice(1) : trimmed;
  const segments = withoutLoginPrefix.split("/");
  const baseName = (segments[segments.length - 1] ?? "").toLowerCase();
  return RECOGNIZED_SHELLS.has(baseName);
}

export function escapeShellSingleQuoted(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function buildCdCommand(path: string): string {
  return `cd -- ${escapeShellSingleQuoted(path)}`;
}
