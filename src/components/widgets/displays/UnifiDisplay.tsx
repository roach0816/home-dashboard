"use client";

import type { Widget } from "@/lib/types";
import type { UnifiData } from "@/lib/integrations/unifi";
import { useWidgetData } from "@/lib/widgets/useWidgetData";
import { ispIcon } from "@/lib/ispIcons";
import { WidgetFrame, WidgetLoading, WidgetError, StatRow, StatusLine, type DataSource } from "../primitives";
import WidgetLogo from "../WidgetLogo";
import Tooltip from "../Tooltip";

export default function UnifiDisplay({
  widget,
  compact,
  href,
  icon,
  sources,
}: {
  widget: Extract<Widget, { type: "unifi" }>;
  compact?: boolean;
  href?: string;
  icon?: string;
  sources?: DataSource[];
}) {
  const label = widget.config.label || "UniFi Network";
  const { data, error } = useWidgetData<UnifiData>(widget.id, (widget.config.refreshSeconds ?? 60) * 1000);

  if (error) return <WidgetError label={label} error={error} compact={compact} href={href} icon={icon} sources={sources} />;
  if (!data) return <WidgetLoading label={label} compact={compact} href={href} icon={icon} sources={sources} />;

  const wanOk = data.wanStatus === "ok";
  const allDevicesOnline = data.devicesOnline === data.deviceCount;
  const offlineCount = data.deviceCount - data.devicesOnline;
  const failingOver = data.wans.find((w) => w.failoverFor);
  const warning = [
    data.deviceCount > 0 && !allDevicesOnline ? `${offlineCount} UniFi device(s) offline` : undefined,
    failingOver
      ? `Failed over to ${failingOver.ispName ?? failingOver.name} (${failingOver.failoverFor!.join(", ")} down)`
      : undefined,
  ]
    .filter(Boolean)
    .join("; ");

  return (
    <WidgetFrame
      label={label}
      compact={compact}
      href={href}
      icon={icon}
      sources={sources}
      warning={warning || undefined}
    >
      <StatRow
        compact={compact}
        items={[
          { value: data.wirelessClients, caption: "WLAN clients" },
          { value: data.wiredClients, caption: "LAN clients" },
          { value: `${data.devicesOnline}/${data.deviceCount}`, caption: "devices online" },
        ]}
      />

      {compact ? null : data.wans.length > 0 ? (
        <div
          className="grid gap-1 border-t border-border pt-2"
          style={{ gridTemplateColumns: `repeat(${data.wans.length}, minmax(0, 1fr))` }}
        >
          {data.wans.map((wan, i) => {
            const statusTone =
              wan.health === "offline"
                ? "text-red-500"
                : wan.health === "degraded"
                  ? "text-orange-500"
                  : wan.health === "online"
                    ? "text-emerald-500"
                    : "text-muted";
            // A backup carrying traffic for a downed primary is flagged in
            // orange rather than the normal "Active" accent: it works, but
            // it's not how things are meant to be running.
            const badge = wan.failoverFor ? "Failover" : wan.active ? "Active" : undefined;
            const highlight = wan.failoverFor
              ? "bg-orange-500/10 ring-1 ring-orange-500/60"
              : wan.active
                ? "bg-accent/10 ring-1 ring-accent/60"
                : "";
            const badgeTone = wan.failoverFor ? "text-orange-500" : wan.active ? "text-accent" : "text-muted";
            const body = (
              <div
                className={`flex w-full flex-col items-center gap-0.5 rounded-md px-0.5 py-0.5 text-center ${highlight}`}
              >
                <span className={`truncate text-[10px] font-medium ${badgeTone}`}>
                  ISP {wan.wanNumber ?? i + 1}
                  {badge ? ` · ${badge}` : ""}
                </span>
                <div className="flex h-6 w-6 items-center justify-center">
                  <WidgetLogo icon={ispIcon(wan.ispName)} size={22} />
                </div>
                <span className={`max-w-full truncate text-[11px] ${statusTone}`}>{wan.ispName ?? "Unknown ISP"}</span>
              </div>
            );
            const tooltip = [
              wan.failoverFor
                ? `Failover · covering for ${wan.failoverFor.join(", ")}`
                : wan.active
                ? wan.loadSharePercent != null
                  ? `Active · ${wan.loadSharePercent}% of load-balanced traffic`
                  : "Active uplink"
                : undefined,
              wan.healthReason,
              wan.latencyMs != null ? `${wan.latencyMs} ms` : undefined,
              wan.downMbps != null && wan.upMbps != null ? `${wan.downMbps}/${wan.upMbps} Mbps (down/up)` : undefined,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              // `flex` so the Tooltip wrapper (inline-flex) is laid out as a
              // flex item, not inline content — otherwise it sits on a text
              // line and gets pushed down by the line's strut, misaligning
              // WANs with a tooltip against ones without (no plan speed set).
              <div key={wan.name} className="flex min-w-0">
                {tooltip ? (
                  <Tooltip label={tooltip} className="w-full">
                    {body}
                  </Tooltip>
                ) : (
                  body
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <StatusLine text={`WAN: ${data.wanStatus}${data.wanIp ? ` (${data.wanIp})` : ""}`} tone={wanOk ? "good" : "bad"} />
      )}
    </WidgetFrame>
  );
}
