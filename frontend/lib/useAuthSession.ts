"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchSession, login, logout } from "./api";

export type UseAuthSessionResult = {
  authReady: boolean;
  isAuthenticated: boolean;
  currentUser: string;
  authBusy: boolean;
  loginError: string;
  signIn: (username: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  markUnauthorized: () => void;
};

export function useAuthSession(): UseAuthSessionResult {
  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [loginError, setLoginError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function checkSession() {
      try {
        const session = await fetchSession();
        if (!cancelled) {
          setIsAuthenticated(session.authenticated);
          setCurrentUser(session.user);
        }
      } catch {
        if (!cancelled) {
          setIsAuthenticated(false);
          setCurrentUser("");
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    }

    void checkSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (username: string, password: string): Promise<boolean> => {
    const trimmedUser = username.trim();
    const trimmedPassword = password.trim();
    if (!trimmedUser || !trimmedPassword) {
      setLoginError("ユーザー名とパスワードを入力してください。");
      return false;
    }

    try {
      setAuthBusy(true);
      setLoginError("");
      const result = await login(trimmedUser, trimmedPassword);
      setIsAuthenticated(true);
      setCurrentUser(result.user);
      return true;
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "login failed");
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    await logout();
    setIsAuthenticated(false);
    setCurrentUser("");
  }, []);

  const markUnauthorized = useCallback((): void => {
    setIsAuthenticated(false);
    setCurrentUser("");
  }, []);

  return {
    authReady,
    isAuthenticated,
    currentUser,
    authBusy,
    loginError,
    signIn,
    signOut,
    markUnauthorized,
  };
}
