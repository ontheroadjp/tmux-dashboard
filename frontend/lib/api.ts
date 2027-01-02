import type { TerminalPalette } from "./terminal-colors";

const DEFAULT_LOGIN_EXPIRES_IN_SECONDS = 86400;
const DEFAULT_MAX_MESSAGES_PER_PANE = 10;

export const DASHBOARD_SESSION_NAME = "tmux-dashboard";
export const PANE_LIMIT_EXCEEDED_CODE = "PANE_LIMIT_EXCEEDED";
export const PANE_LIMIT_EXCEEDED_MESSAGE = "これ以上新規ペインは作成できません";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function formatActionError(error: unknown, fallback = "action failed"): string {
  if (error instanceof ApiError && error.code === PANE_LIMIT_EXCEEDED_CODE) {
    return PANE_LIMIT_EXCEEDED_MESSAGE;
  }
  return error instanceof Error ? error.message : fallback;
}

function resolveApiBase(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_BASE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  return "";
}

export const API_BASE = resolveApiBase();
export const API_LABEL = API_BASE ? API_BASE : "same-origin /api";

function buildApiUrl(path: string): string {
  if (!API_BASE) {
    return `/api${path}`;
  }
  return `${API_BASE}${path}`;
}

export type ProcessInfo = {
  pid?: string;
  ppid?: string;
  user?: string;
  elapsed?: string;
  command?: string;
};

export type PaneInfo = {
  id: string;
  index: number;
  active: boolean;
  pid: string;
  current_command: string;
  current_path: string;
  title: string;
  process: ProcessInfo;
};

export type SessionWindow = {
  id: string;
  index: number;
  name: string;
  active: boolean;
  pane_count: number;
  panes: PaneInfo[];
};

export type SessionWindows = {
  session: string;
  windows: SessionWindow[];
};

export type Snapshot = {
  allowed_actions: string[];
  tmux: {
    available: boolean;
    running: boolean;
    error: string;
    sessions: Array<{
      name: string;
      window_count: number;
      attached: boolean;
      windows: SessionWindow[];
    }>;
  };
  network: {
    listening_servers: Array<{ command: string; pid: string; user: string; address: string }>;
    ssh_connections: Array<{ pid: string; ppid: string; user: string; command: string }>;
    ssh_tunnels: Array<{ pid: string; user: string; command: string; kind: string }>;
  };
};

export type AuthSession = {
  authenticated: boolean;
  user: string;
};

export type PaneDetail = {
  session: {
    name: string;
    attached: boolean;
  };
  window: {
    id: string;
    index: number;
    name: string;
    active: boolean;
  };
  pane: PaneInfo;
  // Omitted when output_ansi is present, so the same text is not sent twice (#92).
  output?: string;
  output_ansi?: string;
  // 0-based output line numbers, omitted when empty (#131).
  output_soft_wraps?: number[];
  output_full_lines?: number[];
  output_palette?: TerminalPalette;
  allowed_actions?: string[];
};

export type DirectoryEntry = {
  name: string;
  path: string;
};

export type DirectoryListing = {
  path: string;
  parent: string | null;
  directories: DirectoryEntry[];
};

export type AgentKind = "claude_code" | "codex" | "gemini" | "agy";

export type HistoryStatus = "available" | "missing" | "unreadable";

export type AgentNotification = {
  timestamp: string;
  service: string;
  event_type: string;
  text: string;
  delivered: boolean;
};

export type AgentPane = {
  pane_id: string;
  pane_index: number;
  pane_active: boolean;
  session_name: string;
  window_id: string;
  window_index: number;
  window_name: string;
  agent: AgentKind;
  agent_label: string;
  title: string;
  notifications: AgentNotification[];
};

export type AgentPanesResponse = {
  tmux: {
    available: boolean;
    running: boolean;
    error: string;
  };
  history: {
    status: HistoryStatus;
    max_messages_per_pane: number;
  };
  panes: AgentPane[];
};

async function requestApi(
  path: string,
  init: RequestInit,
  label: string
): Promise<{ url: string; resp: Response }> {
  const url = buildApiUrl(path);
  try {
    const resp = await fetch(url, init);
    return { url, resp };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "network error";
    throw new Error(`${label} request failed: ${msg} (${url})`);
  }
}

function assertAuthorizedAndOk(
  resp: Response,
  url: string,
  failureLabel: string,
  detail?: string,
  code?: string
): void {
  if (resp.ok) {
    return;
  }
  if (resp.status === 401) {
    clearConditionalCaches();
    throw new Error("unauthorized");
  }
  throw new ApiError(detail ?? `${failureLabel}: ${resp.status} (${url})`, resp.status, code);
}

async function parseJsonSafely<T extends Record<string, unknown>>(resp: Response): Promise<Partial<T>> {
  return (await resp.json().catch(() => ({}))) as Partial<T>;
}

type ConditionalGet<T> = {
  get: (path: string) => Promise<T>;
  clear: () => void;
};

// Keeps only the latest response. Returning the same object on 304 lets React skip the state update,
// and still restores the data after the caller has cleared its own state (#93).
function createConditionalGet<T>(
  label: string,
  parse: (resp: Response) => Promise<T>
): ConditionalGet<T> {
  let cached: { path: string; etag: string; data: T } | null = null;

  return {
    async get(path) {
      // Captured per request, so a concurrent response cannot swap the data this ETag refers to.
      const sent = cached?.path === path ? cached : null;
      const init: RequestInit = { cache: "no-store" };
      if (sent) {
        init.headers = { "If-None-Match": sent.etag };
      }
      const { url, resp } = await requestApi(path, init, label);
      if (resp.status === 304 && sent) {
        return sent.data;
      }
      assertAuthorizedAndOk(resp, url, `${label} request failed`);
      const data = await parse(resp);
      const etag = resp.headers.get("etag");
      cached = etag ? { path, etag, data } : null;
      return data;
    },
    clear() {
      cached = null;
    },
  };
}

const snapshotRequest = createConditionalGet<Snapshot>(
  "snapshot",
  async (resp) => (await resp.json()) as Snapshot
);

function parseLineNumbers(value: unknown): number[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is number => Number.isInteger(item)) : undefined;
}

const paneDetailRequest = createConditionalGet<PaneDetail>("pane detail", async (resp) => {
  const json = (await resp.json()) as { ok: boolean } & PaneDetail;
  return {
    session: json.session,
    window: json.window,
    pane: json.pane,
    output: typeof json.output === "string" ? json.output : undefined,
    output_ansi: typeof json.output_ansi === "string" ? json.output_ansi : undefined,
    output_soft_wraps: parseLineNumbers(json.output_soft_wraps),
    output_full_lines: parseLineNumbers(json.output_full_lines),
    output_palette: json.output_palette,
    allowed_actions: Array.isArray(json.allowed_actions)
      ? json.allowed_actions.filter((item): item is string => typeof item === "string")
      : [],
  };
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAgentKind(value: unknown): value is AgentKind {
  return value === "claude_code" || value === "codex" || value === "gemini" || value === "agy";
}

function isHistoryStatus(value: unknown): value is HistoryStatus {
  return value === "available" || value === "missing" || value === "unreadable";
}

function parseAgentNotification(value: unknown): AgentNotification | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.timestamp !== "string" ||
    typeof value.service !== "string" ||
    typeof value.event_type !== "string" ||
    typeof value.text !== "string" ||
    typeof value.delivered !== "boolean"
  ) {
    return null;
  }
  return {
    timestamp: value.timestamp,
    service: value.service,
    event_type: value.event_type,
    text: value.text,
    delivered: value.delivered,
  };
}

function parseAgentPane(value: unknown): AgentPane | null {
  if (!isRecord(value)) {
    return null;
  }
  if (
    typeof value.pane_id !== "string" ||
    typeof value.pane_index !== "number" ||
    typeof value.pane_active !== "boolean" ||
    typeof value.session_name !== "string" ||
    typeof value.window_id !== "string" ||
    typeof value.window_index !== "number" ||
    typeof value.window_name !== "string" ||
    !isAgentKind(value.agent) ||
    typeof value.agent_label !== "string" ||
    typeof value.title !== "string"
  ) {
    return null;
  }
  const notifications = Array.isArray(value.notifications)
    ? value.notifications
        .map(parseAgentNotification)
        .filter((item): item is AgentNotification => item !== null)
    : [];
  return {
    pane_id: value.pane_id,
    pane_index: value.pane_index,
    pane_active: value.pane_active,
    session_name: value.session_name,
    window_id: value.window_id,
    window_index: value.window_index,
    window_name: value.window_name,
    agent: value.agent,
    agent_label: value.agent_label,
    title: value.title,
    notifications,
  };
}

function parseAgentPanesResponse(raw: unknown): AgentPanesResponse {
  const root = isRecord(raw) ? raw : {};
  const tmux = isRecord(root.tmux) ? root.tmux : {};
  const history = isRecord(root.history) ? root.history : {};
  const panes = Array.isArray(root.panes)
    ? root.panes.map(parseAgentPane).filter((item): item is AgentPane => item !== null)
    : [];
  return {
    tmux: {
      available: typeof tmux.available === "boolean" ? tmux.available : false,
      running: typeof tmux.running === "boolean" ? tmux.running : false,
      error: typeof tmux.error === "string" ? tmux.error : "",
    },
    history: {
      status: isHistoryStatus(history.status) ? history.status : "missing",
      max_messages_per_pane:
        typeof history.max_messages_per_pane === "number"
          ? history.max_messages_per_pane
          : DEFAULT_MAX_MESSAGES_PER_PANE,
    },
    panes,
  };
}

const agentPanesRequest = createConditionalGet<AgentPanesResponse>("agent panes", async (resp) =>
  parseAgentPanesResponse(await resp.json())
);

function clearConditionalCaches(): void {
  snapshotRequest.clear();
  paneDetailRequest.clear();
  agentPanesRequest.clear();
}

export async function fetchSnapshot(): Promise<Snapshot> {
  return snapshotRequest.get("/snapshot");
}

export async function fetchAgentPanes(): Promise<AgentPanesResponse> {
  return agentPanesRequest.get("/agents");
}

export async function fetchPaneDetail(paneId: string): Promise<PaneDetail> {
  return paneDetailRequest.get(`/panes/${encodeURIComponent(paneId)}`);
}

export async function fetchSessionWindows(sessionName: string): Promise<SessionWindows> {
  const encodedSessionName = encodeURIComponent(sessionName);
  const { url, resp } = await requestApi(
    `/sessions/${encodedSessionName}/windows`,
    { cache: "no-store" },
    "session windows"
  );
  assertAuthorizedAndOk(resp, url, "session windows request failed");
  const json = (await resp.json()) as { ok?: boolean; session?: unknown; windows?: unknown };
  return {
    session: typeof json.session === "string" ? json.session : sessionName,
    windows: Array.isArray(json.windows) ? (json.windows as SessionWindow[]) : [],
  };
}

function isDirectoryEntry(value: unknown): value is DirectoryEntry {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Record<string, unknown>).name === "string" &&
    typeof (value as Record<string, unknown>).path === "string"
  );
}

export async function fetchDirectories(
  path?: string,
  options?: { includeHidden?: boolean }
): Promise<DirectoryListing> {
  const params = new URLSearchParams();
  if (path !== undefined && path !== "") {
    params.set("path", path);
  }
  if (options?.includeHidden) {
    params.set("include_hidden", "1");
  }
  const query = params.toString();
  const apiPath = query ? `/directories?${query}` : "/directories";
  const { url, resp } = await requestApi(apiPath, { cache: "no-store" }, "directories");
  const json = await parseJsonSafely<{
    ok?: boolean;
    path?: unknown;
    parent?: unknown;
    directories?: unknown;
    error?: unknown;
    code?: unknown;
  }>(resp);

  const detail = typeof json.error === "string" ? json.error : undefined;
  const code = typeof json.code === "string" ? json.code : undefined;
  assertAuthorizedAndOk(resp, url, "directories request failed", detail, code);

  return {
    path: typeof json.path === "string" ? json.path : (path ?? "/"),
    parent: typeof json.parent === "string" ? json.parent : null,
    directories: Array.isArray(json.directories)
      ? json.directories.filter(isDirectoryEntry)
      : [],
  };
}

export type ActionResponse = {
  ok?: boolean;
  error?: string;
  code?: string;
  stderr?: string;
  stdout?: string;
  returncode?: number;
  pane_id?: string;
  session?: string;
};

export async function postAction(
  action: string,
  payload: Record<string, unknown>
): Promise<Partial<ActionResponse>> {
  const { url, resp } = await requestApi(
    `/actions/${action}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "action"
  );

  const json = await parseJsonSafely<ActionResponse>(resp);

  const detail = json.stderr || json.error || json.stdout;
  const code = typeof json.code === "string" ? json.code : undefined;
  assertAuthorizedAndOk(resp, url, "action failed", detail, code);
  return json;
}

export async function login(user: string, password: string): Promise<{ user: string; expires_in: number }> {
  const url = buildApiUrl("/auth/login");
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user, password }),
  });
  const json = await parseJsonSafely<{
    ok?: boolean;
    user?: string;
    expires_in?: number;
    error?: string;
  }>(resp);
  if (!resp.ok || !json.ok) {
    throw new Error(json.error ?? `login failed: ${resp.status} (${url})`);
  }
  return { user: json.user ?? "", expires_in: json.expires_in ?? DEFAULT_LOGIN_EXPIRES_IN_SECONDS };
}

export async function fetchSession(): Promise<AuthSession> {
  const url = buildApiUrl("/auth/session");
  const resp = await fetch(url, { cache: "no-store" });
  const json = await parseJsonSafely<{
    authenticated?: boolean;
    user?: string;
  }>(resp);
  if (!resp.ok) {
    return { authenticated: false, user: "" };
  }
  return {
    authenticated: Boolean(json.authenticated),
    user: json.user ?? "",
  };
}

export async function logout(): Promise<void> {
  clearConditionalCaches();
  const url = buildApiUrl("/auth/logout");
  await fetch(url, { method: "POST" });
}
