"use client";

import type { LiveStatus } from "@/lib/live/status";
import { cn } from "@/lib/utils";

/**
 * The one vehicle marker every map uses: a car seen from above, turned to its direction of travel
 * (0 = north), in its status colour (green moving, yellow idle, red stopped, grey offline) or in
 * the brand teal where the map has no status (history playback, a shared link, the heatmap).
 * `VehicleBadge` is the React version (AdvancedMarker, MapLibre Marker); `vehicleBadgeSvg` draws
 * the same car as an SVG image for Google's classic `Marker`, which only takes an icon URL.
 */

export type VehicleKind = "truck" | "van" | "bike" | "car";

/** Body colour per status, with a darker outline. */
export const STATUS_COLOURS: Record<LiveStatus, { body: string; edge: string }> = {
  moving: { body: "#22c55e", edge: "#15803d" },
  idle: { body: "#facc15", edge: "#a16207" },
  stopped: { body: "#ef4444", edge: "#b91c1c" },
  offline: { body: "#9ca3af", edge: "#4b5563" },
};

/** Colour where the map has no status. */
const NO_STATUS = { body: "#3BB8AE", edge: "#0B6E69" };

function colours(status: LiveStatus | null | undefined) {
  return status ? STATUS_COLOURS[status] : NO_STATUS;
}

/** The car's drawing in a 24×44 box, pointing up (north). Colours are our own constants. */
function carMarkup(body: string, edge: string): string {
  return [
    // wheels
    `<rect x="0.5" y="8" width="3" height="7" rx="1.2" fill="#1f2937"/>`,
    `<rect x="20.5" y="8" width="3" height="7" rx="1.2" fill="#1f2937"/>`,
    `<rect x="0.5" y="29" width="3" height="7" rx="1.2" fill="#1f2937"/>`,
    `<rect x="20.5" y="29" width="3" height="7" rx="1.2" fill="#1f2937"/>`,
    // body
    `<path d="M12 1.5c5.6 0 8.6 2.6 9 7.4l.6 25.4c.1 5.2-3.2 8.2-9.6 8.2s-9.7-3-9.6-8.2L3 8.9c.4-4.8 3.4-7.4 9-7.4Z" fill="${body}" stroke="${edge}" stroke-width="1.2"/>`,
    // headlights
    `<rect x="5" y="2.8" width="3.4" height="1.6" rx=".8" fill="#fef9c3"/>`,
    `<rect x="15.6" y="2.8" width="3.4" height="1.6" rx=".8" fill="#fef9c3"/>`,
    // windscreen, roof, rear window
    `<path d="M5.4 12.5c1.6-1.6 3.8-2.4 6.6-2.4s5 .8 6.6 2.4l-1.1 4.2c-1.6-.6-3.4-.9-5.5-.9s-3.9.3-5.5.9Z" fill="#1e293b" opacity=".85"/>`,
    `<rect x="6.6" y="17.6" width="10.8" height="11.5" rx="2.2" fill="${body}" stroke="${edge}" stroke-opacity=".45" stroke-width=".8"/>`,
    `<path d="M6.3 30.8c1.6.7 3.5 1 5.7 1s4.1-.3 5.7-1l.9 3.6c-1.8 1-4 1.5-6.6 1.5s-4.8-.5-6.6-1.5Z" fill="#1e293b" opacity=".75"/>`,
    // mirrors
    `<path d="M3.2 13.4 1.4 14.6M20.8 13.4l1.8 1.2" stroke="${edge}" stroke-width="1.4" stroke-linecap="round"/>`,
  ].join("");
}

const SIZES = { sm: { box: "size-9", car: "h-8 w-[18px]" }, md: { box: "size-11", car: "h-10 w-[22px]" } } as const;

/** `kind` / `typeName` are accepted for callers that know them; every vehicle is drawn as the car. */
export function VehicleBadge({
  heading,
  status,
  size = "md",
  className,
}: {
  kind?: VehicleKind | null;
  typeName?: string | null;
  heading?: number | null;
  status?: LiveStatus | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const { body, edge } = colours(status);
  return (
    <span className={cn("relative inline-grid cursor-pointer place-items-center transition-transform", SIZES[size].box, className)}>
      <svg
        viewBox="0 0 24 44"
        className={cn(SIZES[size].car, "drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)] transition-transform duration-500")}
        style={{ transform: `rotate(${heading ?? 0}deg)` }}
        aria-hidden
        dangerouslySetInnerHTML={{ __html: carMarkup(body, edge) }}
      />
    </span>
  );
}

/**
 * The car as an SVG data URL (44×44, car centred) for `google.maps.Marker`'s `icon.url`; use
 * anchor (22, 22). Headings are rounded to 10° so a playing route reuses a handful of images.
 */
export function vehicleBadgeSvg({ heading, status }: { heading?: number | null; status?: LiveStatus | null }): string {
  const { body, edge } = colours(status);
  const h = typeof heading === "number" ? Math.round(heading / 10) * 10 : 0;
  // 24×44 car scaled to 20×36.7, centred on (22, 22).
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">` +
    `<g transform="rotate(${h} 22 22) translate(12 3.67) scale(0.8333)">${carMarkup(body, edge)}</g>` +
    `</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
