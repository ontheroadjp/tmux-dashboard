"use client";

import type { ReactNode } from "react";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { dashboardTheme } from "../../lib/theme";

type DashboardThemeProviderProps = {
  children: ReactNode;
};

export function DashboardThemeProvider({ children }: DashboardThemeProviderProps) {
  return (
    <ThemeProvider theme={dashboardTheme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
