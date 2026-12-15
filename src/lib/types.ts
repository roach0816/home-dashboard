import type { ThemeId } from "@/lib/themes";
import type { SportsLeague } from "@/lib/sportsLeagues";

export type Bookmark = {
  id: string;
  title: string;
  url: string;
  description?: string;
  /**
   * Either an Iconify icon id ("mdi:home-assistant", "selfhst:proxmox") or a
   * direct image URL. Unset falls back to an auto-fetched favicon.
   */
  icon?: string;
};

export type Category = {
  id: string;
  title: string;
  bookmarks: Bookmark[];
};

// ---- Widgets -------------------------------------------------------------
//
// Every widget config may set `label` to override its display name. Fields
// that hold credentials (API keys, passwords, tokens) are never part of
// these config types — they live in the server-only secret store, keyed by
// widget id (see src/lib/store.ts). The registry in src/lib/widgets/registry.ts
// declares which fields are secret for each widget type.

export type WidgetCardSize = "full" | "half";

export type BaseWidgetConfig = {
  label?: string;
  /** How often to poll for new data. Ignored by widgets that don't auto-refresh (e.g. the speed test). */
  refreshSeconds?: number;
  /** Card width in the widgets row — "half" condenses the display to fit a narrower card. */
  cardSize?: WidgetCardSize;
  /**
   * When true, the whole card links out to the device/service it shows data
   * about (the registry's `linkField` config key), opening in a new tab.
   */
  linkToDevice?: boolean;
};

export type WeatherDisplayMode = "full" | "current" | "forecast";
export type WeatherProvider = "tempest" | "ecowitt";

export type WeatherWidgetConfig = BaseWidgetConfig & {
  provider?: WeatherProvider;
  /** Tempest only. */
  stationId?: number;
  /** Ecowitt only — local gateway (GW1100/GW2000/etc.) IP or hostname. Current conditions are read directly from it. */
  ecowittHost?: string;
  /** Ecowitt only — needed for forecast, since the local gateway has no location data of its own. */
  latitude?: number;
  longitude?: number;
  /**
   * Optional public page for this station's data (e.g. a Weather Underground
   * or Tempest station page). The card's cloud icon links to it.
   */
  publicUrl?: string;
  unit: "fahrenheit" | "celsius";
  display: WeatherDisplayMode;
  forecastDays: number;
};

export type HomeAssistantConfig = BaseWidgetConfig & {
  baseUrl: string;
  insecureTls?: boolean;
};

export type ProxmoxConfig = BaseWidgetConfig & {
  baseUrl: string;
  insecureTls?: boolean;
};

export type KubernetesConfig = BaseWidgetConfig & {
  apiUrl: string;
  insecureTls?: boolean;
  /** Optional Rancher UI URL — the API server URL isn't a web page, so "Link card to device" targets this instead. */
  rancherUrl?: string;
};

export type AdguardNode = {
  id: string;
  label: string;
  baseUrl: string;
};

export type AdguardConfig = BaseWidgetConfig & {
  nodes: AdguardNode[];
};

export type UnifiConfig = BaseWidgetConfig & {
  baseUrl: string;
  site: string;
  insecureTls?: boolean;
};

export type PiholeConfig = BaseWidgetConfig & {
  baseUrl: string;
};

export type MeshcoreHomeConfig = BaseWidgetConfig & {
  baseUrl: string;
};

export type PortainerConfig = BaseWidgetConfig & {
  baseUrl: string;
  insecureTls?: boolean;
};

export type PlexConfig = BaseWidgetConfig & {
  baseUrl: string;
};

export type JellyfinConfig = BaseWidgetConfig & {
  baseUrl: string;
};

export type SonarrConfig = BaseWidgetConfig & {
  baseUrl: string;
  calendarDays: number;
};

export type RadarrConfig = BaseWidgetConfig & {
  baseUrl: string;
  calendarDays: number;
};

export type TruenasConfig = BaseWidgetConfig & {
  baseUrl: string;
  insecureTls?: boolean;
};

export type UptimeKumaConfig = BaseWidgetConfig & {
  baseUrl: string;
};

export type EnphaseConfig = BaseWidgetConfig & {
  /** Local Envoy gateway IP/hostname, e.g. http://envoy.local */
  baseUrl: string;
  /**
   * Which stats the card shows. Unset means the default: now and today on,
   * last 7 days and lifetime off (the card's original two stats), so cards
   * saved before these options existed look the same.
   */
  showNow?: boolean;
  showToday?: boolean;
  showLastSevenDays?: boolean;
  showLifetime?: boolean;
};

export type SpeedtestConfig = BaseWidgetConfig;

export type NextcloudConfig = BaseWidgetConfig & {
  baseUrl: string;
};

export type PingMonitorConfig = BaseWidgetConfig & {
  host: string;
  port: number;
};

export type PrinterConfig = BaseWidgetConfig & {
  /** IP or hostname — the printer's SNMP agent, almost always the same address as its web UI. */
  host: string;
  /** SNMP port, default 161. */
  port: number;
};

export type SynologyConfig = BaseWidgetConfig & {
  baseUrl: string;
  insecureTls?: boolean;
};

export type HdhomerunConfig = BaseWidgetConfig & {
  host: string;
  /** HTTP API port, default 80. */
  port: number;
};

export type SportsTeamConfig = BaseWidgetConfig & {
  league: SportsLeague;
  /** ESPN team id — see src/lib/sportsLeagues.ts. */
  teamId: string;
};

export type MlbMagicNumberConfig = BaseWidgetConfig & {
  /** ESPN MLB team id — see MLB_TEAMS in src/lib/sportsLeagues.ts. */
  teamId: string;
};

export type Widget =
  | { id: string; type: "tempest-weather"; config: WeatherWidgetConfig }
  | { id: string; type: "home-assistant"; config: HomeAssistantConfig }
  | { id: string; type: "proxmox"; config: ProxmoxConfig }
  | { id: string; type: "kubernetes"; config: KubernetesConfig }
  | { id: string; type: "adguard"; config: AdguardConfig }
  | { id: string; type: "unifi"; config: UnifiConfig }
  | { id: string; type: "pihole"; config: PiholeConfig }
  | { id: string; type: "meshcore-home"; config: MeshcoreHomeConfig }
  | { id: string; type: "portainer"; config: PortainerConfig }
  | { id: string; type: "plex"; config: PlexConfig }
  | { id: string; type: "jellyfin"; config: JellyfinConfig }
  | { id: string; type: "sonarr"; config: SonarrConfig }
  | { id: string; type: "radarr"; config: RadarrConfig }
  | { id: string; type: "truenas"; config: TruenasConfig }
  | { id: string; type: "uptime-kuma"; config: UptimeKumaConfig }
  | { id: string; type: "enphase"; config: EnphaseConfig }
  | { id: string; type: "speedtest"; config: SpeedtestConfig }
  | { id: string; type: "nextcloud"; config: NextcloudConfig }
  | { id: string; type: "ping-monitor"; config: PingMonitorConfig }
  | { id: string; type: "printer-snmp"; config: PrinterConfig }
  | { id: string; type: "synology"; config: SynologyConfig }
  | { id: string; type: "hdhomerun"; config: HdhomerunConfig }
  | { id: string; type: "sports-team"; config: SportsTeamConfig }
  | { id: string; type: "mlb-magic-number"; config: MlbMagicNumberConfig };

export type WidgetTypeId = Widget["type"];

export type DashboardData = {
  title: string;
  subtitle: string;
  theme: ThemeId;
  categories: Category[];
  widgets: Widget[];
};
