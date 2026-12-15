import "server-only";
import type { UnifiConfig } from "@/lib/types";
import { integrationFetch } from "@/lib/insecureFetch";
import { assertOk } from "./util";

export type UnifiWan = {
  name: string;
  /** The controller's WAN number: 1 for "WAN", 2 for "WAN2", … — what UniFi's own UI calls WAN1/WAN2/WAN3. */
  wanNumber?: number;
  ispName?: string;
  /** Configured plan speed, in Mbps — this is what the WAN is set up for, not a live measurement. */
  downMbps?: number;
  upMbps?: number;
  /** Live up/down, read off the gateway device's own wan1/2/3 telemetry — undefined if it couldn't be matched. */
  up?: boolean;
  /**
   * True for each WAN currently carrying traffic: the gateway's current
   * uplink, plus — in load-balancing mode — every load-balanced WAN that
   * isn't offline.
   */
  active?: boolean;
  /** This WAN's share of load-balanced traffic (0–100), among the active load-balanced WANs. */
  loadSharePercent?: number;
  /**
   * Set when this WAN is a backup carrying traffic because the WAN(s) it
   * backs up are down: the ISP names of those WANs.
   */
  failoverFor?: string[];
  /**
   * Whether this WAN can actually reach the internet right now — not just
   * whether its port has link. Undefined when there isn't enough data.
   */
  health?: WanHealth;
  /** Why `health` is what it is, for display (e.g. "No link", "High latency"). */
  healthReason?: string;
  /** Average latency to UniFi's WAN monitor targets, in ms. */
  latencyMs?: number;
};

export type WanHealth = "online" | "degraded" | "offline";

export type UnifiData = {
  totalClients: number;
  wiredClients: number;
  wirelessClients: number;
  deviceCount: number;
  devicesOnline: number;
  wanStatus: string;
  wanIp?: string;
  /** Per-WAN provider info, when the controller supports the newer v2 WAN API. Empty if not. */
  wans: UnifiWan[];
};

async function login(base: string, username: string, password: string, insecure?: boolean) {
  // UniFi OS consoles (UDM/UDM-Pro/Cloud Gateway) use /api/auth/login and proxy
  // the classic controller API under /proxy/network. Older self-hosted
  // Controller software uses /api/login directly. Try UniFi OS first.
  let res = await integrationFetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    insecure,
  });
  let prefix = "/proxy/network";
  if (res.status === 404) {
    res = await integrationFetch(`${base}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
      insecure,
    });
    prefix = "";
  }
  await assertOk(res, "UniFi");

  const getSetCookie = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const raw = typeof getSetCookie === "function" ? getSetCookie.call(res.headers) : [];
  const cookie = raw.length > 0 ? raw.map((c) => c.split(";")[0]).join("; ") : res.headers.get("set-cookie");
  if (!cookie) throw new Error("UniFi login did not return a session cookie.");
  return { cookie, prefix };
}

type RawWan = UnifiWan & { networkgroup?: string; failoverPriority?: number };

/** Best-effort — this v2 API is only on newer UniFi OS controllers. Returns [] if unsupported. */
async function fetchWanProviders(
  base: string,
  prefix: string,
  site: string,
  headers: Record<string, string>,
  insecure: boolean | undefined,
): Promise<RawWan[]> {
  try {
    const res = await integrationFetch(`${base}${prefix}/v2/api/site/${site}/wan/enriched-configuration`, {
      headers,
      insecure,
      cache: "no-store",
    });
    if (!res.ok) return [];
    const body = (await res.json()) as unknown;
    const list: unknown[] = Array.isArray(body)
      ? body
      : Array.isArray((body as { data?: unknown[] })?.data)
        ? (body as { data: unknown[] }).data
        : [body];

    const wans: RawWan[] = [];
    for (const entry of list) {
      const e = entry as {
        configuration?: {
          name?: string;
          wan_networkgroup?: string;
          wan_failover_priority?: number;
          wan_provider_capabilities?: { download_kilobits_per_second?: number; upload_kilobits_per_second?: number };
        };
        details?: { service_provider?: { name?: string } };
      };
      const name = e?.configuration?.name || e?.configuration?.wan_networkgroup;
      if (!name) continue;

      const ispName = e?.details?.service_provider?.name;
      const downKbps = e?.configuration?.wan_provider_capabilities?.download_kilobits_per_second;
      const upKbps = e?.configuration?.wan_provider_capabilities?.upload_kilobits_per_second;
      // Controllers report every WAN-capable port the hardware has, even
      // ones that were never actually set up. An unconfigured port has no
      // known ISP and no configured speed (verified against a real
      // controller: an unused WAN slot reports 0/0 kbps capacity), unlike
      // a real WAN that's simply down right now.
      if (!ispName && !downKbps && !upKbps) continue;

      wans.push({
        name,
        ispName,
        downMbps: downKbps ? Math.round(downKbps / 1000) : undefined,
        upMbps: upKbps ? Math.round(upKbps / 1000) : undefined,
        networkgroup: e?.configuration?.wan_networkgroup,
        failoverPriority:
          typeof e?.configuration?.wan_failover_priority === "number" ? e.configuration.wan_failover_priority : undefined,
      });
    }
    return wans;
  } catch {
    return [];
  }
}

/** "WAN" → 1, "WAN2" → 2, … */
function wanNumber(networkgroup: string | undefined): number | undefined {
  const m = networkgroup?.match(/^WAN(\d*)$/i);
  return m ? (m[1] ? Number(m[1]) : 1) : undefined;
}

type LoadBalancing = { distributed: boolean; byGroup: Record<string, { distributed: boolean; weight?: number }> };

/**
 * Multi-WAN mode and each WAN's role in it, from the v2 load-balancing API
 * (verified against a real UDM: top-level `mode` is "DISTRIBUTED" when load
 * balancing is on; each entry in `wan_interfaces` is "DISTRIBUTED" when
 * it's in the pool, "FAILOVER_ONLY" when it's a backup). Best-effort like
 * fetchWanProviders: undefined if unsupported, which leaves active-WAN
 * detection to the gateway's single current uplink.
 */
async function fetchLoadBalancing(
  base: string,
  prefix: string,
  site: string,
  headers: Record<string, string>,
  insecure: boolean | undefined,
): Promise<LoadBalancing | undefined> {
  try {
    const res = await integrationFetch(`${base}${prefix}/v2/api/site/${site}/wan/load-balancing/configuration`, {
      headers,
      insecure,
      cache: "no-store",
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as {
      mode?: unknown;
      wan_interfaces?: Array<{ mode?: unknown; weight?: unknown; wan_networkgroup?: unknown }>;
    };
    if (typeof body?.mode !== "string" || !Array.isArray(body.wan_interfaces)) return undefined;
    const byGroup: LoadBalancing["byGroup"] = {};
    for (const wan of body.wan_interfaces) {
      if (typeof wan?.wan_networkgroup !== "string") continue;
      byGroup[wan.wan_networkgroup] = {
        distributed: wan.mode === "DISTRIBUTED",
        weight: typeof wan.weight === "number" && wan.weight > 0 ? wan.weight : undefined,
      };
    }
    return { distributed: body.mode === "DISTRIBUTED", byGroup };
  } catch {
    return undefined;
  }
}

type GatewayWan = {
  /** Physical link on the port. True even with no internet behind it (e.g. a Starlink router with no dish). */
  up?: boolean;
  ip?: string;
  ifname?: string;
  /** The gateway's own internet-reachability verdict, from `last_wan_status` ("online"/"offline") and `last_wan_interfaces[].alive`. */
  reachable?: boolean;
  /** Live latency to the gateway's monitor targets, in ms. */
  latencyMs?: number;
};

type GatewaySpeedTest = { ifname: string; downMbps: number; runAt?: number };

/**
 * Live per-WAN telemetry, read off the gateway device itself rather than
 * derived from historical uptime stats (which could show "ok" for a WAN
 * that's down right now if it's mostly been fine over the stats window).
 * Gateway devices expose their WAN ports as wan1/wan2/wan3 sub-objects;
 * wan_networkgroup values "WAN", "WAN2", "WAN3" map onto those 1:1, and
 * `last_wan_status` / `last_wan_interfaces` are keyed by those same
 * networkgroups (verified against a real UDM). The device's own `uplink`
 * describes whichever WAN it's routing out of right now. Returns empty
 * results if no gateway device (with this shape) is found — best-effort,
 * matching fetchWanProviders' pattern.
 */
function gatewayWans(devices: unknown[]): {
  byGroup: Record<string, GatewayWan>;
  uplink?: { ifname?: string; ip?: string; comment?: string };
  speedTest?: GatewaySpeedTest;
} {
  for (const device of devices) {
    const d = device as Record<string, unknown>;
    if (!d.wan1 && !d.wan2) continue;
    const lastStatus = (d.last_wan_status ?? {}) as Record<string, unknown>;
    const lastInterfaces = (d.last_wan_interfaces ?? {}) as Record<string, { alive?: unknown } | undefined>;
    const byGroup: Record<string, GatewayWan> = {};
    for (const key of ["wan1", "wan2", "wan3"]) {
      const wan = d[key] as { up?: unknown; ip?: unknown; ifname?: unknown; latency?: unknown } | undefined;
      if (!wan) continue;
      const networkgroup = key === "wan1" ? "WAN" : `WAN${key.slice(3)}`;
      const status = lastStatus[networkgroup];
      const alive = lastInterfaces[networkgroup]?.alive;
      byGroup[networkgroup] = {
        up: typeof wan.up === "boolean" ? wan.up : undefined,
        ip: typeof wan.ip === "string" && wan.ip ? wan.ip : undefined,
        ifname: typeof wan.ifname === "string" && wan.ifname ? wan.ifname : undefined,
        reachable:
          status === "online" ? true : status === "offline" ? false : typeof alive === "boolean" ? alive : undefined,
        latencyMs: typeof wan.latency === "number" && wan.latency > 0 ? Math.round(wan.latency) : undefined,
      };
    }
    const u = d.uplink as { name?: unknown; ip?: unknown; comment?: unknown } | undefined;
    const uplink = u
      ? {
          ifname: typeof u.name === "string" ? u.name : undefined,
          ip: typeof u.ip === "string" ? u.ip : undefined,
          comment: typeof u.comment === "string" ? u.comment : undefined,
        }
      : undefined;
    // Only trusted when it names the interface it ran over — the health
    // endpoint's copy of this result doesn't, and a test run while a backup
    // WAN was active would otherwise be pinned on the primary.
    const st = d["speedtest-status"] as { source_interface?: unknown; xput_download?: unknown; rundate?: unknown } | undefined;
    const speedTest =
      st && typeof st.source_interface === "string" && typeof st.xput_download === "number" && st.xput_download > 0
        ? {
            ifname: st.source_interface,
            downMbps: st.xput_download,
            runAt: typeof st.rundate === "number" ? st.rundate : undefined,
          }
        : undefined;
    return { byGroup, uplink, speedTest };
  }
  return { byGroup: {} };
}

/**
 * Which WAN (by networkgroup) traffic is going out of right now, or
 * undefined if that can't be pinned to exactly one. Tries, in order: the
 * gateway's uplink interface name, its uplink's own WAN label, then the
 * WAN IP the health endpoint reports — each matched against the per-WAN
 * telemetry. A WAN known to be down is never reported as active.
 */
function activeWanGroup(
  byGroup: Record<string, GatewayWan>,
  uplink: { ifname?: string; ip?: string; comment?: string } | undefined,
  healthWanIp: string | undefined,
): string | undefined {
  const groups = Object.entries(byGroup).filter(([, w]) => w.up !== false);
  const unique = (matches: Array<[string, GatewayWan]>) => (matches.length === 1 ? matches[0][0] : undefined);

  if (uplink?.ifname) {
    const hit = unique(groups.filter(([, w]) => w.ifname === uplink.ifname));
    if (hit) return hit;
  }
  if (uplink?.comment) {
    const label = uplink.comment.toUpperCase();
    if (groups.some(([g]) => g === label)) return label;
  }
  for (const ip of [uplink?.ip, healthWanIp]) {
    if (!ip) continue;
    const hit = unique(groups.filter(([, w]) => w.ip === ip));
    if (hit) return hit;
  }
  return undefined;
}

/** Latency above this (ms) marks a WAN degraded. Starlink and 5G home internet normally sit well under it. */
const HIGH_LATENCY_MS = 150;
/** A speed test below this fraction of the WAN's configured plan speed marks it degraded. */
const SLOW_SPEED_FRACTION = 0.25;
/** Speed tests older than this are too stale to judge a WAN by. */
const SPEED_TEST_MAX_AGE_S = 24 * 60 * 60;

type WanMonitorStats = { latencyMs?: number; checks: number; failing: number };

/**
 * Per-WAN results from UniFi's WAN monitors (the gateway's periodic
 * pings/DNS lookups out of each WAN), from the health endpoint's
 * `uptime_stats`, keyed by networkgroup ("WAN", "WAN2", …). Despite the
 * name, `alerting_monitors` is not "monitors failing right now": it's the
 * set used for alerting, each carrying its current `health` ("good"/"bad").
 * `latency_average` is over the stats window, so it's only a fallback for
 * the gateway's live per-WAN latency.
 */
function wanMonitorStats(healthWan: unknown): Record<string, WanMonitorStats> {
  const uptime = (healthWan as { uptime_stats?: unknown } | undefined)?.uptime_stats;
  if (!uptime || typeof uptime !== "object") return {};
  const result: Record<string, WanMonitorStats> = {};
  for (const [group, raw] of Object.entries(uptime as Record<string, unknown>)) {
    const st = raw as { latency_average?: unknown; alerting_monitors?: unknown } | undefined;
    if (!st || typeof st !== "object") continue;
    const checks = Array.isArray(st.alerting_monitors) ? (st.alerting_monitors as Array<{ health?: unknown }>) : [];
    result[group.toUpperCase()] = {
      // 0 / missing means "no successful pings", not an instant round trip.
      latencyMs: typeof st.latency_average === "number" && st.latency_average > 0 ? Math.round(st.latency_average) : undefined,
      checks: checks.filter((m) => m?.health === "good" || m?.health === "bad").length,
      failing: checks.filter((m) => m?.health === "bad").length,
    };
  }
  return result;
}

function classifyWan(
  gw: GatewayWan | undefined,
  monitors: WanMonitorStats | undefined,
  latencyMs: number | undefined,
  speedTest: { downMbps: number; planDownMbps: number } | undefined,
): { health?: WanHealth; healthReason?: string } {
  if (gw?.up === false) return { health: "offline", healthReason: "No link" };
  if (gw?.reachable === false) return { health: "offline", healthReason: "No internet" };
  if (monitors && monitors.checks > 0 && monitors.failing >= monitors.checks) {
    return { health: "offline", healthReason: "No internet" };
  }
  if (monitors && monitors.failing > 0) {
    return { health: "degraded", healthReason: `${monitors.failing} of ${monitors.checks} health checks failing` };
  }
  if (latencyMs != null && latencyMs > HIGH_LATENCY_MS) return { health: "degraded", healthReason: "High latency" };
  if (speedTest && speedTest.downMbps < speedTest.planDownMbps * SLOW_SPEED_FRACTION) {
    return { health: "degraded", healthReason: `Slow (${Math.round(speedTest.downMbps)} Mbps measured)` };
  }
  if (gw?.reachable === true || (monitors && monitors.checks > 0) || gw?.up === true) {
    return { health: "online", healthReason: "Online" };
  }
  return {};
}

export async function fetchUnifiData(
  config: UnifiConfig,
  secrets: Record<string, string>,
): Promise<UnifiData> {
  const { username, password } = secrets;
  if (!username || !password) throw new Error("UniFi credentials not configured.");

  const base = config.baseUrl.replace(/\/$/, "");
  const site = config.site || "default";
  const { cookie, prefix } = await login(base, username, password, config.insecureTls);
  const headers = { Cookie: cookie };

  const clientsRes = await integrationFetch(`${base}${prefix}/api/s/${site}/stat/sta`, {
    headers,
    insecure: config.insecureTls,
    cache: "no-store",
  });
  await assertOk(clientsRes, "UniFi");
  const clientsBody = (await clientsRes.json()) as { data: Array<{ is_wired?: boolean }> };
  const clients = clientsBody.data ?? [];
  const wiredClients = clients.filter((c) => c.is_wired).length;

  const devicesRes = await integrationFetch(`${base}${prefix}/api/s/${site}/stat/device`, {
    headers,
    insecure: config.insecureTls,
    cache: "no-store",
  });
  await assertOk(devicesRes, "UniFi");
  const devicesBody = (await devicesRes.json()) as { data: Array<{ state?: number }> };
  const devices = devicesBody.data ?? [];
  const gateway = gatewayWans(devices);

  const healthRes = await integrationFetch(`${base}${prefix}/api/s/${site}/stat/health`, {
    headers,
    insecure: config.insecureTls,
    cache: "no-store",
  });
  await assertOk(healthRes, "UniFi");
  const healthBody = (await healthRes.json()) as {
    data: Array<{ subsystem: string; status: string; wan_ip?: string }>;
  };
  const wan = healthBody.data?.find((s) => s.subsystem === "wan");
  const monitorsByGroup = wanMonitorStats(wan);

  const [rawWans, loadBalancing] = await Promise.all([
    fetchWanProviders(base, prefix, site, headers, config.insecureTls),
    fetchLoadBalancing(base, prefix, site, headers, config.insecureTls),
  ]);
  const uplinkGroup = activeWanGroup(gateway.byGroup, gateway.uplink, wan?.wan_ip);
  const nowS = Date.now() / 1000;
  const classified = rawWans.map(({ name, ispName, downMbps, upMbps, networkgroup, failoverPriority }) => {
    const gw = networkgroup ? gateway.byGroup[networkgroup] : undefined;
    const monitors = networkgroup ? monitorsByGroup[networkgroup] : undefined;
    const latencyMs = gw?.latencyMs ?? monitors?.latencyMs;
    const st = gateway.speedTest;
    const speedTest =
      st && downMbps && gw?.ifname === st.ifname && (st.runAt == null || nowS - st.runAt < SPEED_TEST_MAX_AGE_S)
        ? { downMbps: st.downMbps, planDownMbps: downMbps }
        : undefined;
    const status = classifyWan(gw, monitors, latencyMs, speedTest);
    const lb = loadBalancing?.distributed && networkgroup ? loadBalancing.byGroup[networkgroup] : undefined;
    const inPool = !!lb?.distributed;
    // In the load-balancing pool and able to carry traffic.
    const balancing = inPool && status.health !== "offline";
    const wan: UnifiWan = {
      name,
      wanNumber: wanNumber(networkgroup),
      ispName,
      downMbps,
      upMbps,
      up: gw?.up,
      active: balancing || (uplinkGroup !== undefined && networkgroup === uplinkGroup),
      latencyMs: status.health === "offline" ? undefined : latencyMs,
      ...status,
    };
    return { wan, inPool, failoverPriority, balancingWeight: balancing ? lb?.weight : undefined };
  });

  // Share of traffic among the load-balanced WANs that are up right now, so
  // a pool member dropping out shows the others picking up its share.
  const totalWeight = classified.reduce((sum, c) => sum + (c.balancingWeight ?? 0), 0);

  // A backup is "failing over" when it's carrying traffic in place of the
  // WANs it backs up. In load-balancing mode those are the pool members
  // (it's not one of them); in failover mode, every WAN with a higher
  // failover priority (lower number). Either way only the ones not
  // carrying traffic themselves count.
  const lbMode = !!loadBalancing?.distributed;
  const failoverFor = (c: (typeof classified)[number]): string[] | undefined => {
    if (!c.wan.active) return undefined;
    const primaries = classified.filter((o) => {
      if (o === c || o.wan.active) return false;
      if (lbMode) return !c.inPool && o.inPool;
      return c.failoverPriority != null && o.failoverPriority != null && o.failoverPriority < c.failoverPriority;
    });
    return primaries.length > 0
      ? primaries
          .sort((a, b) => (a.failoverPriority ?? Infinity) - (b.failoverPriority ?? Infinity))
          .map((o) => o.wan.ispName ?? o.wan.name)
      : undefined;
  };

  const wans: UnifiWan[] = classified
    .map((c) => ({
      ...c.wan,
      loadSharePercent:
        c.balancingWeight && totalWeight > 0 ? Math.round((c.balancingWeight / totalWeight) * 100) : undefined,
      failoverFor: failoverFor(c),
    }))
    // Match the controller's own WAN1/WAN2/WAN3 order; its API lists them in no particular order.
    .sort((a, b) => (a.wanNumber ?? Infinity) - (b.wanNumber ?? Infinity));

  return {
    totalClients: clients.length,
    wiredClients,
    wirelessClients: clients.length - wiredClients,
    deviceCount: devices.length,
    devicesOnline: devices.filter((d) => d.state === 1).length,
    wanStatus: wan?.status ?? "unknown",
    wanIp: wan?.wan_ip,
    wans,
  };
}
