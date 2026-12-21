"use client";

import { Card, CardContent, Divider, List, ListItem, ListItemText, Stack, Typography } from "@mui/material";
import LanIcon from "@mui/icons-material/Lan";
import type { Snapshot } from "../../lib/api";

type NetworkPanelProps = {
  network: Snapshot["network"] | null;
};

export function NetworkPanel({ network }: NetworkPanelProps) {
  return (
    <Card sx={{ mb: 2 }}>
      <CardContent>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
          <LanIcon color="primary" />
          <Typography variant="h6">Network</Typography>
        </Stack>

        <Typography variant="subtitle2">Listening Servers</Typography>
        <List dense>
          {network?.listening_servers.map((item, idx) => (
            <ListItem key={`${item.pid}-${idx}`} disableGutters>
              <ListItemText primary={`${item.command} (${item.pid})`} secondary={`${item.user} ${item.address}`} />
            </ListItem>
          ))}
        </List>

        <Divider sx={{ my: 1 }} />

        <Typography variant="subtitle2">SSH Connections</Typography>
        <List dense>
          {network?.ssh_connections.map((item) => (
            <ListItem key={item.pid} disableGutters>
              <ListItemText primary={`pid ${item.pid}`} secondary={item.command} />
            </ListItem>
          ))}
        </List>

        <Divider sx={{ my: 1 }} />

        <Typography variant="subtitle2">SSH Tunnels</Typography>
        <List dense>
          {network?.ssh_tunnels.map((item) => (
            <ListItem key={item.pid} disableGutters>
              <ListItemText primary={`pid ${item.pid}`} secondary={item.command} />
            </ListItem>
          ))}
        </List>
      </CardContent>
    </Card>
  );
}
