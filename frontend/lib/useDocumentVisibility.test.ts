import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDocumentVisibility } from "./useDocumentVisibility";

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
}

describe("useDocumentVisibility", () => {
  afterEach(() => {
    setVisibilityState("visible");
    vi.restoreAllMocks();
  });

  it("returns true when document is initially visible", () => {
    setVisibilityState("visible");

    const { result } = renderHook(() => useDocumentVisibility());

    expect(result.current).toBe(true);
  });

  it("returns false when document is initially hidden", () => {
    setVisibilityState("hidden");

    const { result } = renderHook(() => useDocumentVisibility());

    expect(result.current).toBe(false);
  });

  it("updates on visibilitychange transitions between hidden and visible", () => {
    setVisibilityState("visible");

    const { result } = renderHook(() => useDocumentVisibility());
    expect(result.current).toBe(true);

    act(() => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe(false);

    act(() => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe(true);
  });

  it("removes the visibilitychange listener on unmount", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");

    const { unmount } = renderHook(() => useDocumentVisibility());

    const addedCall = addSpy.mock.calls.find(([event]) => event === "visibilitychange");
    expect(addedCall).toBeDefined();

    unmount();

    expect(removeSpy).toHaveBeenCalledWith("visibilitychange", addedCall?.[1]);
  });
});
