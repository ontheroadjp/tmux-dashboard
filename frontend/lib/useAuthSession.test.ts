import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "./api";
import { useAuthSession } from "./useAuthSession";

describe("useAuthSession", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("bootstraps authenticated session state from fetchSession", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: true,
      user: "alice",
    });

    const { result } = renderHook(() => useAuthSession());

    expect(result.current.authReady).toBe(false);

    await waitFor(() => {
      expect(result.current.authReady).toBe(true);
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.currentUser).toBe("alice");
  });

  it("falls back to unauthenticated when fetchSession rejects", async () => {
    vi.spyOn(api, "fetchSession").mockRejectedValue(new Error("network failure"));

    const { result } = renderHook(() => useAuthSession());

    await waitFor(() => {
      expect(result.current.authReady).toBe(true);
    });
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.currentUser).toBe("");
  });

  it("validates credentials, handles login errors, signs in, signs out, and marks unauthorized", async () => {
    vi.spyOn(api, "fetchSession").mockResolvedValue({
      authenticated: false,
      user: "",
    });
    const loginSpy = vi.spyOn(api, "login");
    const logoutSpy = vi.spyOn(api, "logout").mockResolvedValue();

    const { result } = renderHook(() => useAuthSession());
    await waitFor(() => {
      expect(result.current.authReady).toBe(true);
    });

    let ok = true;
    await act(async () => {
      ok = await result.current.signIn(" ", "");
    });
    expect(ok).toBe(false);
    expect(loginSpy).not.toHaveBeenCalled();
    expect(result.current.loginError).toBe("ユーザー名とパスワードを入力してください。");

    loginSpy.mockRejectedValueOnce(new Error("invalid credentials"));
    await act(async () => {
      ok = await result.current.signIn("alice", "wrong");
    });
    expect(ok).toBe(false);
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.loginError).toBe("invalid credentials");

    loginSpy.mockResolvedValueOnce({ user: "alice", expires_in: 86400 });
    await act(async () => {
      ok = await result.current.signIn(" alice ", " secret ");
    });
    expect(ok).toBe(true);
    expect(loginSpy).toHaveBeenCalledWith("alice", "secret");
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.currentUser).toBe("alice");
    expect(result.current.loginError).toBe("");

    act(() => {
      result.current.markUnauthorized();
    });
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.currentUser).toBe("");

    loginSpy.mockResolvedValueOnce({ user: "bob", expires_in: 86400 });
    await act(async () => {
      await result.current.signIn("bob", "pw");
    });
    expect(result.current.isAuthenticated).toBe(true);

    await act(async () => {
      await result.current.signOut();
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.currentUser).toBe("");
  });
});
