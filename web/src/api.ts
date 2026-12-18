export type ConnectionType = "proxmox" | "homeassistant" | "adguard" | "opnsense" | "portainer" | "qnap" | "nut" | "wgdashboard" | "availability" | "printer" | "mosquitto" | "zigbee2mqtt";

export interface AppState {
  setup_required: boolean;
  setup_token_required: boolean;
  version: string;
  user: string | null;
  theme: string;
  accent: string;
  require_login: boolean;
}

export type NotifyLanguage = "" | "es" | "en";

export interface AppSettings {
  theme: string;
  accent: string;
  require_login: boolean;
  notify_language: NotifyLanguage;
  notify_delay_seconds: number;
}

export type ChannelType = "telegram" | "ntfy" | "webhook";

/** Canal de avisos tal como lo devuelve el servidor: nunca incluye sus secretos. */
export interface Channel {
  id: string;
  name: string;
  type: ChannelType;
  enabled: boolean;
  tls_skip_verify: boolean;
  chat_id?: string;
  server?: string;
  updated_at: string;
}

/** Los secretos vacíos o ausentes conservan el valor guardado. */
export interface ChannelInput {
  id?: string;
  name: string;
  type: ChannelType;
  enabled: boolean;
  tls_skip_verify: boolean;
  chat_id?: string;
  server?: string;
  token?: string;
  topic?: string;
  url?: string;
  language?: "es" | "en";
}

export type Tone = "good" | "warn" | "bad" | "muted";

export interface LogEntry {
  id: number;
  at: string;
  channel: string;
  channel_type: ChannelType;
  event: "change" | "test";
  services: { name: string; tone: Tone; previous: Tone }[];
  result: "ok" | "error";
  code?: string;
  attempts: number;
}

export interface PlacedWidget {
  id: string;
  connection_id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Page {
  id: string;
  name: string;
  widgets: PlacedWidget[];
}

export interface Connection {
  id: string;
  name: string;
  type: ConnectionType;
  base_url: string;
  username: string;
  interval_seconds: number;
  tls_skip_verify: boolean;
  options: Record<string, boolean> | null;
  entities: string[] | null;
  link_url: string;
  notify: boolean;
  // Vacío, el icono de su tipo; "none", sin icono; si no, el slug del icono.
  icon: string;
  show_access: boolean;
  updated_at: string;
}

export interface ConnectionInput {
  name: string;
  type: ConnectionType;
  base_url: string;
  username: string;
  secret?: string;
  privacy_secret?: string;
  interval_seconds: number;
  tls_skip_verify: boolean;
  options: Record<string, boolean>;
  entities: string[];
  link_url: string;
  notify: boolean;
  icon: string;
  show_access: boolean;
}

/** Enlace guardado: un sitio que Talaia no vigila. Icono vacío, sin icono. */
export interface SavedLink {
  id: string;
  name: string;
  url: string;
  icon: string;
}

export interface LinkGroup {
  id: string;
  name: string;
  links: SavedLink[];
}

export interface DashboardLink {
  name: string;
  url: string;
  icon: BrandIconData | null;
}

export interface DashboardLinkGroup {
  name: string;
  links: DashboardLink[];
}

export interface EntityOption {
  entity_id: string;
  name: string;
  state: string;
  unit?: string;
  device_class?: string;
}

export interface EntitiesResult {
  ok: boolean;
  error?: string;
  entities?: EntityOption[];
}

export interface HomeAssistantSystem {
  cpu_percent: number;
  memory_percent: number;
  memory_used: number;
  memory_limit: number;
  disk_used: number;
  disk_total: number;
  booted_at?: number;
}

export interface HomeAssistantSummary {
  domains: { domain: string; active: number; total: number }[];
  entities: number;
  unavailable: number;
  updates: number;
  integrations: number;
}

export interface HomeAssistantData {
  version: string;
  state: string;
  safe_mode: boolean;
  recovery_mode: boolean;
  entities: EntityOption[];
  system?: HomeAssistantSystem;
  summary?: HomeAssistantSummary;
}

export interface DomainCount {
  domain: string;
  count: number;
}

export interface AdGuardData {
  version: string;
  running: boolean;
  protection_enabled: boolean;
  queries: number;
  blocked: number;
  blocked_percent: number;
  avg_processing_ms: number;
  period_unit: "hours" | "days" | "";
  period_length: number;
  top_queried?: DomainCount[];
  top_blocked?: DomainCount[];
}

export interface MosquittoData {
  version: string;
  clients_connected: number | null;
  messages_per_minute: number | null;
  uptime_seconds: number | null;
  // El broker no deja leer sus estadísticas.
  limited: boolean;
}

export interface Zigbee2MQTTData {
  version: string;
  running: boolean;
  // Dispositivos vigilados; los que responden son null si ninguno tiene la disponibilidad activada.
  devices_total: number;
  devices_online: number | null;
  devices_offline: number;
  permit_join: boolean;
  restart_required: boolean;
  stale: boolean;
  uptime_seconds: number | null;
  memory_mb: number | null;
}

export interface OPNsenseGateway {
  name: string;
  state: "online" | "degraded" | "offline" | "unmonitored";
  delay_ms?: number;
  loss_percent?: number;
}

export interface OPNsenseData {
  version: string;
  cpu_percent: number;
  uptime_seconds: number;
  memory_used?: number;
  memory_total?: number;
  disk_used?: number;
  disk_total?: number;
  gateways: OPNsenseGateway[];
  wan?: {
    received_bytes: number;
    sent_bytes: number;
    receive_bits_per_second?: number;
    transmit_bits_per_second?: number;
  };
  wireguard?: { tunnels: OPNsenseTunnel[] };
  openvpn?: { instances: OPNsenseOpenVPNInstance[] };
}

export interface OPNsenseOpenVPNInstance {
  name: string;
  role: "server" | "client";
  up: boolean;
  connected_clients: number;
  received_bytes: number;
  sent_bytes: number;
}

export interface OPNsenseTunnel {
  name: string;
  up: boolean;
  connected_peers: number;
  total_peers: number;
  received_bytes: number;
  sent_bytes: number;
}

export interface PortainerEnvironment {
  name: string;
  online: boolean;
  containers?: { running: number; total: number; unhealthy: number; stacks: number; snapshot_at: number };
}

export interface PortainerData {
  version: string;
  environments: PortainerEnvironment[];
}

export interface QNAPTemperature {
  c: number;
  warn_c: number;
  err_c: number;
}

export interface QNAPDisk {
  number: number;
  external: boolean;
  health: "ok" | "warning" | "error" | "unknown";
  temp_c: number | null;
}

export type QNAPStatus = "ready" | "syncing" | "warning" | "degraded" | "error";

export interface QNAPVolume {
  number: number;
  status: QNAPStatus;
  total_bytes: number;
  free_bytes: number;
}

export interface QNAPData {
  version: string;
  cpu_percent: number;
  memory_total_bytes: number;
  memory_used_bytes: number;
  cpu_temperature?: QNAPTemperature;
  system_temperature?: QNAPTemperature;
  fan_failed: boolean;
  storage: QNAPStatus;
  disk_temp_warn_c: number;
  disk_temp_err_c: number;
  disks: QNAPDisk[];
  volumes: QNAPVolume[];
}

// Banderas de ups.status que publica Talaia.
export type NUTFlag =
  | "OL" | "OB" | "LB" | "HB" | "RB" | "CHRG" | "DISCHRG" | "BYPASS" | "CAL" | "OFF" | "OVER" | "TRIM" | "BOOST" | "FSD";

// Un equipo que responde por TCP o HTTP; sin su dirección.
export interface AvailabilityData {
  check: "tcp" | "http";
  latency_ms: number;
  http_status?: number;
}

export interface NUTData {
  version: string;
  model: string;
  status: NUTFlag[];
  charge_percent: number | null;
  runtime_seconds: number | null;
}

export interface PrinterReason {
  reason: string;
  severity: "error" | "warning";
}

export interface PrinterMarker {
  name: string;
  // #RRGGBB, o vacío si la impresora no lo da.
  color: string;
  type: string;
  // Porcentaje, o null si la impresora no lo sabe.
  level: number | null;
  low: number;
}

export interface PrinterData {
  model: string;
  firmware: string;
  status: "idle" | "processing" | "stopped";
  accepting_jobs: boolean;
  reasons: PrinterReason[];
  markers: PrinterMarker[];
}

export interface WGDashboardTunnel {
  name: string;
  protocol: string;
  up: boolean;
  connected_peers: number;
  total_peers: number;
  received_bytes: number;
  sent_bytes: number;
}

export interface WGDashboardData {
  version: string;
  tunnels: WGDashboardTunnel[];
}

export interface Count {
  running: number;
  total: number;
}

export interface ProxmoxGuest {
  vmid: number;
  name: string;
  type: "qemu" | "lxc";
  status: string;
  cpu: number;
  max_cpu: number;
  mem_used: number;
  mem_total: number;
}

export interface ProxmoxNode {
  name: string;
  online: boolean;
  cpu: number;
  max_cpu: number;
  mem_used: number;
  mem_total: number;
  disk_used: number;
  disk_total: number;
  vms: Count;
  containers: Count;
  guests?: ProxmoxGuest[];
}

export interface ProxmoxData {
  version: string;
  cluster_name?: string;
  quorate?: boolean;
  nodes_online: number;
  nodes_total: number;
  vms: Count;
  containers: Count;
  cpu: number;
  max_cpu: number;
  mem_used: number;
  mem_total: number;
  nodes: ProxmoxNode[];
}

/** Estado de un servicio calculado por el servidor: color y clave del texto en i18n/states.json. */
export interface ServiceState {
  tone: Tone;
  key: string;
  params?: Record<string, string | number>;
}

/** Un icono de /icons/: lo que hace falta para pintarlo. */
export interface BrandIconData {
  slug: string;
  title: string;
  hex: string;
}

export interface ConnectionState {
  id: string;
  name: string;
  type: ConnectionType;
  link: string;
  show_access: boolean;
  icon: BrandIconData | null;
  status: "pending" | "ok" | "error";
  error?: string;
  state: ServiceState;
  data: unknown;
  checked_at: string | null;
  last_success_at: string | null;
}

export interface DashboardState {
  pages: Page[];
  connections: ConnectionState[];
  link_groups: DashboardLinkGroup[];
}

export interface TestResult {
  ok: boolean;
  error?: string;
  notes?: string[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error ?? "internal");
  return data as T;
}

export const api = {
  state: () => request<AppState>("GET", "/api/state"),
  setup: (username: string, password: string, token: string) =>
    request("POST", "/api/setup", { username, password, ...(token ? { token } : {}) }),
  login: (username: string, password: string) => request("POST", "/api/auth/login", { username, password }),
  logout: () => request("POST", "/api/auth/logout"),
  connections: () => request<Connection[]>("GET", "/api/admin/connections"),
  createConnection: (input: ConnectionInput) => request<Connection>("POST", "/api/admin/connections", input),
  updateConnection: (id: string, input: ConnectionInput) =>
    request<Connection>("PUT", `/api/admin/connections/${encodeURIComponent(id)}`, input),
  testConnection: (input: ConnectionInput & { id?: string }) =>
    request<TestResult>("POST", "/api/admin/connections/test", input),
  listEntities: (input: ConnectionInput & { id?: string }) =>
    request<EntitiesResult>("POST", "/api/admin/connections/entities", input),
  dashboard: () => request<DashboardState>("GET", "/api/dashboard"),
  status: () => request<{ connections: ConnectionState[] }>("GET", "/api/admin/status"),
  panel: () => request<{ pages: Page[] }>("GET", "/api/admin/panel"),
  savePanel: (pages: Page[]) => request<{ pages: Page[] }>("PUT", "/api/admin/panel", { pages }),
  links: () => request<{ groups: LinkGroup[] }>("GET", "/api/admin/links"),
  saveLinks: (groups: LinkGroup[]) => request<{ groups: LinkGroup[] }>("PUT", "/api/admin/links", { groups }),
  settings: () => request<AppSettings>("GET", "/api/admin/settings"),
  saveSettings: (settings: AppSettings) => request<AppSettings>("PUT", "/api/admin/settings", settings),
  changePassword: (current: string, next: string) =>
    request("POST", "/api/admin/password", { current, new: next }),
  channels: () => request<Channel[]>("GET", "/api/admin/notifications/channels"),
  createChannel: (input: ChannelInput) => request<Channel>("POST", "/api/admin/notifications/channels", input),
  updateChannel: (id: string, input: ChannelInput) =>
    request<Channel>("PUT", `/api/admin/notifications/channels/${encodeURIComponent(id)}`, input),
  deleteChannel: (id: string) => request("DELETE", `/api/admin/notifications/channels/${encodeURIComponent(id)}`),
  testSavedChannel: (id: string) =>
    request<LogEntry>("POST", `/api/admin/notifications/channels/${encodeURIComponent(id)}/test`),
  testChannel: (input: ChannelInput) => request<LogEntry>("POST", "/api/admin/notifications/test", input),
  notificationLog: () => request<LogEntry[]>("GET", "/api/admin/notifications/log"),
  deleteConnection: (id: string) => request("DELETE", `/api/admin/connections/${encodeURIComponent(id)}`),
};
