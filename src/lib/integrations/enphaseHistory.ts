import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { z } from "zod";
import { DATA_DIR, readData } from "@/lib/store";

/**
 * The Envoy only reports the present, so to compare against an earlier
 * period the server keeps its own short history of readings: one sample
 * per widget every few minutes, a little over a week of them, in
 * DATA_DIR/enphase-history.json (on the same volume as the dashboard, so
 * it survives restarts). History starts when this code first runs:
 * yesterday's values appear after a day, last week's after a week.
 */
const HISTORY_FILE = path.join(DATA_DIR, "enphase-history.json");
const DAY_MS = 24 * 60 * 60_000;
const SAMPLE_INTERVAL_MS = 5 * 60_000;
const RETENTION_MS = 8 * DAY_MS;
/** Two samples further apart than this (the dashboard was down) aren't interpolated between. */
const MAX_INTERPOLATION_GAP_MS = 3 * SAMPLE_INTERVAL_MS;

const sampleSchema = z.object({
  at: z.number(),
  currentWatts: z.number(),
  todayWattHours: z.number(),
  lastSevenDaysWattHours: z.number().optional(),
});
const historySchema = z.record(z.string(), z.array(sampleSchema));

type Sample = z.infer<typeof sampleSchema>;
type History = z.infer<typeof historySchema>;

/** The same stats one period back; a value is missing when there's no history from then. */
export type EnphasePrevious = {
  /** Output at this time yesterday. */
  currentWatts?: number;
  /** Today's total as it stood at this time yesterday. */
  todayWattHours?: number;
  /** The last-7-days total as it stood a week ago: the 7 days before the current 7. */
  lastSevenDaysWattHours?: number;
};

type HistoryState = { history: Promise<History>; writing: Promise<void> };

declare global {
  var __enphaseHistory: HistoryState | undefined;
}

function state(): HistoryState {
  globalThis.__enphaseHistory ??= {
    history: fs
      .readFile(HISTORY_FILE, "utf-8")
      .then((raw) => historySchema.parse(JSON.parse(raw)))
      .catch(() => ({})),
    writing: Promise.resolve(),
  };
  return globalThis.__enphaseHistory;
}

/**
 * Records this reading (if a sample is due) and returns the readings from
 * one period back. A failure to save history is logged, not thrown, so it
 * never breaks the card.
 */
export async function recordAndComparePrevious(
  widgetId: string,
  reading: Omit<Sample, "at">,
): Promise<EnphasePrevious> {
  const s = state();
  const history = await s.history;
  const now = Date.now();
  try {
    await maybeRecord(s, history, widgetId, { at: now, ...reading });
  } catch (err) {
    console.warn("Enphase history: could not save a reading:", err);
  }
  const samples = history[widgetId] ?? [];
  return {
    currentWatts: valueAt(samples, now - DAY_MS, (x) => x.currentWatts, false),
    todayWattHours: valueAt(samples, now - DAY_MS, (x) => x.todayWattHours, true),
    lastSevenDaysWattHours: valueAt(samples, now - 7 * DAY_MS, (x) => x.lastSevenDaysWattHours, true),
  };
}

async function maybeRecord(s: HistoryState, history: History, widgetId: string, sample: Sample): Promise<void> {
  const samples = history[widgetId] ?? [];
  const last = samples[samples.length - 1];
  if (last && sample.at - last.at < SAMPLE_INTERVAL_MS) return;

  // Only saved widgets get history: the config form's "Test" button runs
  // this too, under a placeholder id. Widgets that were deleted drop out.
  const { widgets } = await readData();
  const liveIds = new Set(widgets.filter((w) => w.type === "enphase").map((w) => w.id));
  if (!liveIds.has(widgetId)) return;

  const cutoff = sample.at - RETENTION_MS;
  for (const id of Object.keys(history)) {
    if (!liveIds.has(id)) delete history[id];
    else history[id] = history[id].filter((x) => x.at >= cutoff);
  }
  (history[widgetId] ??= []).push(sample);

  const snapshot = JSON.stringify(history);
  s.writing = s.writing
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmpFile = `${HISTORY_FILE}.${process.pid}.tmp`;
      await fs.writeFile(tmpFile, snapshot, "utf-8");
      await fs.rename(tmpFile, HISTORY_FILE);
    });
  await s.writing;
}

/**
 * A stat's value at `target`, interpolated between the samples either side
 * of it. A running total that went down between them was reset (a new day
 * for "today"), so the nearer sample is used as-is instead. Undefined when
 * there's no sample close enough to `target`.
 */
function valueAt(
  samples: Sample[],
  target: number,
  pick: (s: Sample) => number | undefined,
  isRunningTotal: boolean,
): number | undefined {
  // Samples are in time order: find the first at or after the target.
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].at < target) lo = mid + 1;
    else hi = mid;
  }
  const before = samples[lo - 1];
  const after = samples[lo];
  const b = before && pick(before);
  const a = after && pick(after);

  if (before && after && b != null && a != null && after.at - before.at <= MAX_INTERPOLATION_GAP_MS) {
    if (!isRunningTotal || a >= b) {
      if (after.at === before.at) return a;
      return b + ((a - b) * (target - before.at)) / (after.at - before.at);
    }
    return target - before.at <= after.at - target ? b : a;
  }

  // Only one usable side: accept it if it's within a sample interval.
  const candidates: Array<[number, number | undefined]> = [];
  if (before) candidates.push([target - before.at, b]);
  if (after) candidates.push([after.at - target, a]);
  const near = candidates.filter(([gap, v]) => v != null && gap <= SAMPLE_INTERVAL_MS).sort((x, y) => x[0] - y[0]);
  return near[0]?.[1];
}
