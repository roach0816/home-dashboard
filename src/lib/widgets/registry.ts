import type { WidgetTypeId } from "@/lib/types";
import { MLB_TEAMS } from "@/lib/sportsLeagues";

export type ConfigFieldSpec = {
  key: string;
  label: string;
  type: "text" | "url" | "number" | "checkbox" | "select";
  placeholder?: string;
  helpText?: string;
  defaultValue?: string | number | boolean;
  /** When true, the field isn't required to save the widget (e.g. an optional link-only URL). */
  optional?: boolean;
  /** Required when type is "select" — value can be a number (e.g. an id) or a string. */
  options?: Array<{ value: string | number; label: string }>;
};

export type SecretFieldSpec = {
  key: string;
  label: string;
  placeholder?: string;
  helpText?: string;
};

export type WidgetDefinition = {
  type: WidgetTypeId;
  name: string;
  description: string;
  icon: string;
  /** Non-secret connection/display fields, rendered by the generic config form. */
  configFields: ConfigFieldSpec[];
  /** Credential fields, stored server-only and never sent back to the browser. */
  secretFields: SecretFieldSpec[];
  /** True for widgets with bespoke config UI (e.g. Tempest's station picker) instead of the generic form. */
  customConfig?: boolean;
  /** Default auto-refresh interval in seconds. Omit for widgets that don't poll (e.g. the speed test). */
  defaultRefreshSeconds?: number;
  /**
   * Config key holding the device/service URL (or host) this widget talks
   * to, used to build the "link card to device" href. Omit for widgets with
   * nothing sensible to link to (weather, speed test).
   */
  linkField?: string;
  /** Data source(s) shown as small icons next to the title. Tempest overrides this dynamically at render time. */
  sources: Array<"cloud" | "lan">;
};

const insecureTlsField: ConfigFieldSpec = {
  key: "insecureTls",
  label: "Allow self-signed certificate",
  type: "checkbox",
  helpText: "Common for local homelab HTTPS admin UIs.",
};

export const WIDGET_REGISTRY: WidgetDefinition[] = [
  {
    type: "tempest-weather",
    sources: ["cloud"],
    // Ecowitt gateways serve a local dashboard; Tempest has no local page,
    // so for Tempest this is always empty and the card never links.
    linkField: "ecowittHost",
    defaultRefreshSeconds: 300,
    name: "Weather Station",
    description:
      "Current conditions and forecast from your own weather station — WeatherFlow Tempest or Ecowitt (e.g. WS90).",
    icon: "mdi:weather-partly-cloudy",
    customConfig: true,
    configFields: [],
    secretFields: [{ key: "token", label: "Tempest API token" }],
  },
  {
    type: "home-assistant",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "Home Assistant",
    description: "Entity count and how many are unavailable.",
    icon: "selfhst:home-assistant",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "http://homeassistant.local:8123" }],
    secretFields: [{ key: "token", label: "Long-lived access token", helpText: "Profile → Security → Long-lived access tokens." }],
  },
  {
    type: "proxmox",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "Proxmox VE",
    description: "CPU/memory/disk usage, and running VMs vs. containers.",
    icon: "selfhst:proxmox",
    configFields: [
      { key: "baseUrl", label: "Base URL", type: "url", placeholder: "https://proxmox.local:8006" },
      insecureTlsField,
    ],
    secretFields: [
      {
        key: "apiToken",
        label: "API token",
        placeholder: "root@pam!mytoken=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
        helpText:
          "Datacenter → Permissions → API Tokens. Use the exact Token ID Proxmox shows you (the \"mytoken\" part is whatever name you gave it, not the literal word) followed by =, then the secret.",
      },
    ],
  },
  {
    type: "kubernetes",
    sources: ["lan"],
    linkField: "rancherUrl",
    defaultRefreshSeconds: 60,
    name: "Kubernetes / Rancher",
    description: "Node readiness and pod status for a k3s/Rancher cluster.",
    icon: "mdi:kubernetes",
    configFields: [
      { key: "apiUrl", label: "API server URL", type: "url", placeholder: "https://k3s.local:6443" },
      insecureTlsField,
      {
        key: "rancherUrl",
        label: "Rancher URL (optional)",
        type: "url",
        placeholder: "https://rancher.local",
        optional: true,
        helpText:
          "Only used for \"Link card to device\" — the API server URL above doesn't host a web page.",
      },
    ],
    secretFields: [{ key: "token", label: "Service account bearer token" }],
  },
  {
    type: "adguard",
    sources: ["lan"],
    defaultRefreshSeconds: 300,
    name: "AdGuard Home",
    description: "Queries and percent blocked across one or more AdGuard Home instances, combined or individually.",
    icon: "selfhst:adguard-home",
    customConfig: true,
    configFields: [],
    secretFields: [],
  },
  {
    type: "unifi",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "UniFi Network",
    description: "WLAN/LAN client counts, device online status, and per-WAN provider status.",
    icon: "selfhst:ubiquiti-unifi",
    configFields: [
      { key: "baseUrl", label: "Controller URL", type: "url", placeholder: "https://unifi.local" },
      { key: "site", label: "Site name", type: "text", defaultValue: "default" },
      insecureTlsField,
    ],
    secretFields: [
      { key: "username", label: "Local admin username" },
      { key: "password", label: "Local admin password" },
    ],
  },
  {
    type: "pihole",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "Pi-hole",
    description: "Queries today, percent blocked, and blocklist size.",
    icon: "selfhst:pi-hole",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "http://pi.hole" }],
    secretFields: [{ key: "password", label: "Password", helpText: "Your Pi-hole admin password (or an app password)." }],
  },
  {
    type: "meshcore-home",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "MeshCore Home",
    description: "Radio status, traffic counters, contacts, and unread messages from your MeshCore Home archive.",
    icon: "selfhst:meshcore",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "http://meshcore.local:8080" }],
    secretFields: [
      { key: "apiKey", label: "API key", helpText: "Settings → API keys in MeshCore Home. A read-only key is enough." },
    ],
  },
  {
    type: "portainer",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "Portainer",
    description: "Running and stopped containers across all environments.",
    icon: "selfhst:portainer",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "https://portainer.local:9443" }, insecureTlsField],
    secretFields: [{ key: "apiKey", label: "API access token", helpText: "User settings → Access tokens." }],
  },
  {
    type: "plex",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "Plex",
    description: "Currently playing streams.",
    icon: "selfhst:plex",
    configFields: [{ key: "baseUrl", label: "Server URL", type: "url", placeholder: "http://plex.local:32400" }],
    secretFields: [{ key: "token", label: "X-Plex-Token" }],
  },
  {
    type: "jellyfin",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "Jellyfin",
    description: "Active playback sessions and library size.",
    icon: "selfhst:jellyfin",
    configFields: [{ key: "baseUrl", label: "Server URL", type: "url", placeholder: "http://jellyfin.local:8096" }],
    secretFields: [{ key: "apiKey", label: "API key", helpText: "Dashboard → API Keys." }],
  },
  {
    type: "sonarr",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "Sonarr",
    description: "Download queue and upcoming episodes.",
    icon: "selfhst:sonarr",
    configFields: [
      { key: "baseUrl", label: "Base URL", type: "url", placeholder: "http://sonarr.local:8989" },
      { key: "calendarDays", label: "Upcoming days", type: "number", defaultValue: 7 },
    ],
    secretFields: [{ key: "apiKey", label: "API key", helpText: "Settings → General → Security." }],
  },
  {
    type: "radarr",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "Radarr",
    description: "Download queue and upcoming movies.",
    icon: "selfhst:radarr",
    configFields: [
      { key: "baseUrl", label: "Base URL", type: "url", placeholder: "http://radarr.local:7878" },
      { key: "calendarDays", label: "Upcoming days", type: "number", defaultValue: 7 },
    ],
    secretFields: [{ key: "apiKey", label: "API key", helpText: "Settings → General → Security." }],
  },
  {
    type: "truenas",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "TrueNAS",
    description: "Pool usage and active alerts.",
    icon: "selfhst:truenas-scale",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "https://truenas.local" }, insecureTlsField],
    secretFields: [{ key: "apiKey", label: "API key", helpText: "Settings → API Keys → Add." }],
  },
  {
    type: "uptime-kuma",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "Uptime Kuma",
    description: "Monitors up vs. down.",
    icon: "selfhst:uptime-kuma",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "http://uptime-kuma.local:3001" }],
    secretFields: [{ key: "apiKey", label: "API key", helpText: "Settings → API Keys." }],
  },
  {
    type: "enphase",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 60,
    name: "Enphase Solar",
    description: "Solar production now, plus energy produced today, over the last 7 days, and lifetime.",
    icon: "selfhst:enphase",
    // Defaults here must match EnphaseDisplay's fallbacks for unset values.
    configFields: [
      { key: "baseUrl", label: "Envoy URL", type: "url", placeholder: "http://envoy.local" },
      { key: "showNow", label: "Show current production", type: "checkbox", defaultValue: true },
      { key: "showToday", label: "Show energy today", type: "checkbox", defaultValue: true },
      { key: "showLastSevenDays", label: "Show energy over the last 7 days", type: "checkbox", defaultValue: false },
      { key: "showLifetime", label: "Show lifetime energy", type: "checkbox", defaultValue: false },
    ],
    secretFields: [{ key: "token", label: "Envoy access token", helpText: "See README for how to generate one." }],
  },
  {
    type: "speedtest",
    sources: ["cloud"],
    name: "Internet Speed Test",
    description: "On-demand download/upload/latency test (Cloudflare, no account needed).",
    icon: "mdi:speedometer",
    configFields: [],
    secretFields: [],
  },
  {
    type: "nextcloud",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "Nextcloud",
    description: "Active users and free storage.",
    icon: "selfhst:nextcloud",
    configFields: [{ key: "baseUrl", label: "Base URL", type: "url", placeholder: "https://nextcloud.local" }],
    secretFields: [
      { key: "username", label: "Admin username" },
      { key: "appPassword", label: "App password", helpText: "Personal settings → Security → Create new app password." },
    ],
  },
  {
    type: "ping-monitor",
    sources: ["lan"],
    linkField: "host",
    defaultRefreshSeconds: 60,
    name: "Ping / Port Monitor",
    description: "Checks whether a host and port is reachable.",
    icon: "mdi:lan-connect",
    configFields: [
      { key: "host", label: "Host", type: "text", placeholder: "192.168.1.10" },
      { key: "port", label: "Port", type: "number", defaultValue: 443 },
    ],
    secretFields: [],
  },
  {
    type: "printer-snmp",
    sources: ["lan"],
    linkField: "host",
    defaultRefreshSeconds: 300,
    name: "Network Printer",
    description: "Toner/ink and other supply levels via SNMP — works with most networked printers (Canon, Brother, HP, and others), not just one brand.",
    icon: "mdi:printer",
    configFields: [
      { key: "host", label: "Printer IP/hostname", type: "text", placeholder: "192.168.1.50" },
      { key: "port", label: "SNMP port", type: "number", defaultValue: 161 },
    ],
    secretFields: [
      {
        key: "community",
        label: "SNMP community string",
        placeholder: "public",
        helpText:
          "Most printers use \"public\" by default (their factory setting) unless you've locked it down yourself.",
      },
    ],
  },
  {
    type: "synology",
    sources: ["lan"],
    linkField: "baseUrl",
    defaultRefreshSeconds: 300,
    name: "Synology NAS",
    description: "Storage volume usage (used/total space) for a Synology DiskStation.",
    icon: "selfhst:synology",
    configFields: [
      { key: "baseUrl", label: "Base URL", type: "url", placeholder: "https://synology.local:5001" },
      insecureTlsField,
    ],
    secretFields: [
      { key: "username", label: "Username" },
      { key: "password", label: "Password" },
    ],
  },
  {
    type: "hdhomerun",
    sources: ["lan"],
    linkField: "host",
    defaultRefreshSeconds: 60,
    name: "HDHomeRun",
    description: "Tuner count and how many are currently in use.",
    icon: "selfhst:hdhomerun",
    configFields: [
      { key: "host", label: "Device IP/hostname", type: "text", placeholder: "192.168.1.60" },
      { key: "port", label: "HTTP API port", type: "number", defaultValue: 80 },
    ],
    secretFields: [],
  },
  {
    type: "sports-team",
    sources: ["cloud"],
    defaultRefreshSeconds: 60,
    name: "Sports Scoreboard",
    description:
      "Live score for one NFL, NBA, MLB, NHL, or MLS team, falling back to its last final score before noon and its next scheduled game after — via ESPN's public API, no key needed.",
    icon: "mdi:scoreboard-outline",
    customConfig: true,
    configFields: [],
    secretFields: [],
  },
  {
    type: "mlb-magic-number",
    sources: ["cloud"],
    defaultRefreshSeconds: 300,
    name: "MLB Magic Number",
    description:
      "Tracks an MLB team's magic number to clinch its division and a Wild Card spot, then a season recap (including postseason results) once the year's over — via ESPN's public API, no key needed.",
    icon: "mdi:trophy-outline",
    configFields: [
      {
        key: "teamId",
        label: "Team",
        type: "select",
        options: MLB_TEAMS.map((t) => ({ value: t.id, label: `${t.name} (${t.division})` })),
      },
    ],
    secretFields: [],
  },
];

export function getWidgetDefinition(type: WidgetTypeId): WidgetDefinition {
  const def = WIDGET_REGISTRY.find((w) => w.type === type);
  if (!def) throw new Error(`Unknown widget type: ${type}`);
  return def;
}
