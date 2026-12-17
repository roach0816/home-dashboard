"use client";

import type { Widget } from "@/lib/types";
import type { EnphaseData } from "@/lib/integrations/enphase";
import { useWidgetData } from "@/lib/widgets/useWidgetData";
import { WidgetFrame, WidgetLoading, WidgetError, StatRow, StatusLine, type DataSource } from "../primitives";

export default function EnphaseDisplay({
  widget,
  compact,
  href,
  icon,
  sources,
}: {
  widget: Extract<Widget, { type: "enphase" }>;
  compact?: boolean;
  href?: string;
  icon?: string;
  sources?: DataSource[];
}) {
  const label = widget.config.label || "Enphase Solar";
  const { data, error } = useWidgetData<EnphaseData>(widget.id, (widget.config.refreshSeconds ?? 60) * 1000);

  if (error) return <WidgetError label={label} error={error} compact={compact} href={href} icon={icon} sources={sources} />;
  if (!data) return <WidgetLoading label={label} compact={compact} href={href} icon={icon} sources={sources} />;

  // Unset options fall back to the registry defaults (now + today on), so
  // cards saved before these options existed look the same.
  const { showNow = true, showToday = true, showLastSevenDays = false, showLifetime = false } = widget.config;
  // Each stat's tooltip gives the same stat one period back.
  const previous = data.previous ?? {};
  const compare = (label: string, prior: number | undefined, format: typeof formatEnergy) => {
    if (prior == null) return `${label}: no reading recorded`;
    const { value, unit } = format(prior);
    return `${label}: ${value} ${unit}`;
  };

  const items: Array<{ value: string; unit: string; caption: string; tooltip?: string }> = [];
  if (showNow) {
    items.push({
      ...formatPower(data.currentWatts),
      caption: "now",
      tooltip: compare("Yesterday at this time", previous.currentWatts, formatPower),
    });
  }
  if (showToday) {
    items.push({
      ...formatEnergy(data.todayWattHours),
      caption: "today",
      tooltip: compare("Yesterday by this time", previous.todayWattHours, formatEnergy),
    });
  }
  if (showLastSevenDays && data.lastSevenDaysWattHours != null) {
    items.push({
      ...formatEnergy(data.lastSevenDaysWattHours),
      caption: "last 7 days",
      tooltip: compare("Previous 7 days", previous.lastSevenDaysWattHours, formatEnergy),
    });
  }
  if (showLifetime && data.lifetimeWattHours != null) {
    items.push({ ...formatEnergy(data.lifetimeWattHours), caption: "lifetime" });
  }

  return (
    <WidgetFrame label={label} compact={compact} href={href} icon={icon} sources={sources}>
      {items.length > 0 ? (
        // More than two stats don't fit across a card, so go to a 2-column grid.
        <StatRow compact={compact} items={items} columns={items.length > 2 ? 2 : undefined} />
      ) : (
        <StatusLine text="No stats selected — choose some in this widget's settings." />
      )}
    </WidgetFrame>
  );
}

function formatPower(watts: number): { value: string; unit: string } {
  return { value: (watts / 1000).toFixed(2), unit: "kW" };
}

/**
 * Energy in a readable unit: MWh from 1,000 kWh up; otherwise kWh, with two
 * decimals under 10 kWh (early-morning and cloudy-day totals) so they don't
 * round to "0.0".
 */
function formatEnergy(wattHours: number): { value: string; unit: string } {
  if (wattHours >= 1_000_000) return { value: (wattHours / 1_000_000).toFixed(2), unit: "MWh" };
  return { value: (wattHours / 1000).toFixed(wattHours < 10_000 ? 2 : 1), unit: "kWh" };
}
