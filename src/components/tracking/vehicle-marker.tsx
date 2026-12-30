import type { LiveStatus } from "@/lib/live/status";
import { cn } from "@/lib/utils";

/**
 * The live map's vehicle pieces, shared by the Google and OpenStreetMap maps: the plate label and
 * the numbered bubble for a group of nearby vehicles with a ring showing their status mix. The
 * vehicle itself is drawn by VehicleBadge (components/map/vehicle-badge.tsx).
 */

export type { LiveStatus };

/** Body colour per status (green moving, yellow idle, red stopped, grey offline), with a darker outline. */
export const STATUS_COLOURS: Record<LiveStatus, { body: string; edge: string }> = {
  moving: { body: "#22c55e", edge: "#15803d" },
  idle: { body: "#facc15", edge: "#a16207" },
  stopped: { body: "#ef4444", edge: "#b91c1c" },
  offline: { body: "#9ca3af", edge: "#4b5563" },
};

/** The plate shown above every vehicle, like the reference fleet map. */
export function PlateTag({ plate, selected }: { plate: string; selected?: boolean }) {
  return (
    <span
      dir="ltr"
      className={cn(
        "pointer-events-none block w-max max-w-40 truncate rounded-[4px] border px-1.5 py-px text-[11px] leading-4 font-bold shadow-sm",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-black/15 bg-white text-[#111827]",
      )}
    >
      {plate}
    </span>
  );
}

/**
 * A group of nearby vehicles: white disc with the count, ringed by one arc per status, sized by
 * how many vehicles it holds.
 */
export function ClusterBubble({ counts, label }: { counts: Record<LiveStatus, number>; label: string }) {
  const total = counts.moving + counts.idle + counts.stopped + counts.offline;
  const size = total >= 50 ? 52 : total >= 10 ? 46 : 40;
  const r = 15;
  const circumference = 2 * Math.PI * r;
  const arcs = (["moving", "idle", "stopped", "offline"] as const)
    .filter((s) => counts[s] > 0)
    .reduce<Array<{ status: LiveStatus; length: number; offset: number }>>((list, status) => {
      const offset = list.reduce((sum, a) => sum + a.length, 0);
      return [...list, { status, length: (counts[status] / total) * circumference, offset }];
    }, []);
  return (
    <span className="grid cursor-pointer place-items-center transition-transform hover:scale-110" style={{ width: size, height: size }} title={label} aria-label={label}>
      <svg viewBox="0 0 36 36" className="size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]" aria-hidden>
        <circle cx="18" cy="18" r="17" fill="#fff" />
        {arcs.map((a) => (
          <circle
            key={a.status}
            cx="18"
            cy="18"
            r={r}
            fill="none"
            stroke={STATUS_COLOURS[a.status].body}
            strokeWidth="3.6"
            strokeDasharray={`${a.length} ${circumference - a.length}`}
            strokeDashoffset={-a.offset}
            transform="rotate(-90 18 18)"
          />
        ))}
        <text x="18" y="18" textAnchor="middle" dominantBaseline="central" fontSize={total >= 100 ? 10 : 12} fontWeight="700" fill="#111827" fontFamily="inherit">
          {total}
        </text>
      </svg>
    </span>
  );
}
