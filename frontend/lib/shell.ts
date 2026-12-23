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
  // Omit `--` for paths not starting with `-` (e.g., absolute paths from the
  // directory picker): custom `cd` wrappers (such as pushd-based zsh functions)
  // and csh/tcsh treat `--` as part of the path and fail with ENOENT (#110).
  const separator = path.startsWith("-") ? "-- " : "";
  return `cd ${separator}${escapeShellSingleQuoted(path)}`;
}
