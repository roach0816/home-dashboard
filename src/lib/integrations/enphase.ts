import "server-only";
import type { EnphaseConfig } from "@/lib/types";
import { integrationFetch } from "@/lib/insecureFetch";
import { assertOk } from "./util";
import { recordAndComparePrevious, type EnphasePrevious } from "./enphaseHistory";

export type EnphaseData = {
  currentWatts: number;
  todayWattHours: number;
  /** Undefined when the Envoy doesn't report it (e.g. older firmware without /api/v1/production). */
  lastSevenDaysWattHours?: number;
  lifetimeWattHours?: number;
  /** The same stats one period back (yesterday, or the previous 7 days), from the server's own history of readings. */
  previous?: EnphasePrevious;
};

type ProductionEntry = {
  type: string;
  activeCount?: number;
  measurementType?: string;
  wNow?: number;
  whToday?: number;
  whLastSevenDays?: number;
  whLifetime?: number;
};

type V1Production = {
  wattsNow?: number;
  wattHoursToday?: number;
  wattHoursSevenDays?: number;
  wattHoursLifetime?: number;
};

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** The Envoy's current readings, plus the same stats one period back. */
export async function fetchEnphaseData(
  widgetId: string,
  config: EnphaseConfig,
  secrets: Record<string, string>,
): Promise<EnphaseData> {
  const data = await readEnvoy(config, secrets);
  const previous = await recordAndComparePrevious(widgetId, {
    currentWatts: data.currentWatts,
    todayWattHours: data.todayWattHours,
    lastSevenDaysWattHours: data.lastSevenDaysWattHours,
  });
  return { ...data, previous };
}

/**
 * Where the numbers come from depends on the Envoy's hardware:
 *
 * - Metered Envoys (production CTs installed) report an `eim` entry in
 *   /production.json with live, metered wNow/whToday. Unmetered Envoys may
 *   still include an `eim` entry, but with activeCount 0 and meaningless
 *   values — so it's only trusted when its meter is active.
 * - Unmetered Envoys (verified on a real one) report only an `inverters`
 *   entry, which has no whToday at all, and whose wNow comes from the
 *   microinverters' periodic reports, so it lags. For these,
 *   /api/v1/production has the Envoy's own running totals (wattsNow,
 *   wattHoursToday), matching what Home Assistant's Enphase integration
 *   shows.
 *
 * The inverters entry is the last resort for "now" if /api/v1/production
 * isn't available.
 */
async function readEnvoy(config: EnphaseConfig, secrets: Record<string, string>): Promise<EnphaseData> {
  const token = secrets.token;
  if (!token) throw new Error("Envoy access token not configured.");

  const base = config.baseUrl.replace(/\/$/, "");
  const headers = { Authorization: `Bearer ${token}` };

  const [res, v1] = await Promise.all([
    integrationFetch(`${base}/production.json`, { headers, cache: "no-store" }),
    fetchV1Production(base, headers),
  ]);
  await assertOk(res, "Enphase Envoy");
  const body = (await res.json()) as { production?: ProductionEntry[] };

  const meter = body.production?.find(
    (p) => p.type === "eim" && (p.activeCount ?? 0) > 0 && (p.measurementType ?? "production") === "production",
  );
  if (meter && typeof meter.wNow === "number" && typeof meter.whToday === "number") {
    return {
      currentWatts: Math.max(0, meter.wNow),
      todayWattHours: meter.whToday,
      lastSevenDaysWattHours: num(meter.whLastSevenDays) ?? num(v1?.wattHoursSevenDays),
      lifetimeWattHours: num(meter.whLifetime) ?? num(v1?.wattHoursLifetime),
    };
  }

  const inverters = body.production?.find((p) => p.type === "inverters");

  if (v1 && typeof v1.wattsNow === "number" && typeof v1.wattHoursToday === "number") {
    return {
      currentWatts: v1.wattsNow,
      todayWattHours: v1.wattHoursToday,
      lastSevenDaysWattHours: num(v1.wattHoursSevenDays),
      lifetimeWattHours: num(v1.wattHoursLifetime) ?? num(inverters?.whLifetime),
    };
  }

  if (!inverters) throw new Error("Unexpected response from Envoy — no production reading found.");
  return {
    currentWatts: inverters.wNow ?? 0,
    todayWattHours: inverters.whToday ?? 0,
    lifetimeWattHours: num(inverters.whLifetime),
  };
}

/** Best-effort: undefined if the endpoint is missing or errors, leaving production.json to answer. */
async function fetchV1Production(base: string, headers: Record<string, string>): Promise<V1Production | undefined> {
  try {
    const res = await integrationFetch(`${base}/api/v1/production`, { headers, cache: "no-store" });
    if (!res.ok) return undefined;
    return (await res.json()) as V1Production;
  } catch {
    return undefined;
  }
}
