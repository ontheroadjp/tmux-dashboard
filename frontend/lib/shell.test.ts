import { describe, expect, it } from "vitest";
import {
  buildCdCommand,
  escapeShellSingleQuoted,
  isRecognizedShell,
} from "./shell";

describe("isRecognizedShell", () => {
  it.each([
    "zsh",
    "bash",
    "sh",
    "fish",
    "dash",
    "ksh",
    "tcsh",
    "csh",
    "ash",
    "-zsh",
    "-bash",
    "/bin/zsh",
    "-/usr/bin/fish",
    " ZSH ",
  ])("recognizes %s as a shell", (command) => {
    expect(isRecognizedShell(command)).toBe(true);
  });

  it.each([
    "vim",
    "nvim",
    "python3",
    "node",
    "claude",
    "less",
    "htop",
    "",
    "   ",
    null,
    undefined,
  ])("does not recognize %s as a shell", (command) => {
    expect(isRecognizedShell(command)).toBe(false);
  });
});

describe("escapeShellSingleQuoted and buildCdCommand", () => {
  it("wraps simple paths in single quotes without --", () => {
    expect(escapeShellSingleQuoted("/workspace/repo")).toBe("'/workspace/repo'");
    expect(buildCdCommand("/workspace/repo")).toBe("cd '/workspace/repo'");
  });

  it("handles spaces, metacharacters, and single quotes safely", () => {
    expect(escapeShellSingleQuoted("/tmp/a b/$HOME;rm -rf /")).toBe(
      "'/tmp/a b/$HOME;rm -rf /'"
    );
    expect(escapeShellSingleQuoted("/tmp/it's here")).toBe("'/tmp/it'\\''s here'");
    expect(buildCdCommand("/tmp/it's here")).toBe("cd '/tmp/it'\\''s here'");
  });

  it("handles root directory", () => {
    expect(buildCdCommand("/")).toBe("cd '/'");
  });

  it("prefixes -- only when path starts with -", () => {
    expect(buildCdCommand("-weird")).toBe("cd -- '-weird'");
    expect(buildCdCommand("-")).toBe("cd -- '-'");
  });
});
