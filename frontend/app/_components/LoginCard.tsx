"use client";

import { FormEvent, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Stack, TextField, Typography } from "@mui/material";
import TerminalIcon from "@mui/icons-material/Terminal";

type LoginCardProps = {
  busy: boolean;
  error: string;
  onLogin: (username: string, password: string) => Promise<boolean>;
};

export function LoginCard({ busy, error, onLogin }: LoginCardProps) {
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await onLogin(loginUser, loginPass);
    if (ok) {
      setLoginPass("");
    }
  }

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "linear-gradient(180deg, #EDF5FF 0%, #F7F9FC 65%)",
        p: 2,
      }}
    >
      <Card sx={{ width: "100%", maxWidth: 420 }}>
        <CardContent>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <TerminalIcon color="primary" />
            <Typography variant="h6">tmux dashboard login</Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            ダッシュボードを表示するにはログインしてください。
          </Typography>
          {error ? (
            <Alert severity="error" sx={{ mb: 1 }}>
              {error}
            </Alert>
          ) : null}
          <Stack component="form" spacing={1.5} onSubmit={handleSubmit}>
            <TextField
              size="small"
              label="user"
              autoComplete="username"
              value={loginUser}
              onChange={(e) => setLoginUser(e.target.value)}
            />
            <TextField
              size="small"
              label="password"
              type="password"
              autoComplete="current-password"
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
            />
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? "logging in..." : "login"}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
