import type { Metadata } from "next";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v15-appRouter";
import { DashboardThemeProvider } from "./_components/DashboardThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "tmux dashboard",
  description: "tmux sessions/windows/panes dashboard",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <meta name="format-detection" content="telephone=no, date=no, email=no, address=no" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Roboto+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AppRouterCacheProvider>
          <DashboardThemeProvider>{children}</DashboardThemeProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
