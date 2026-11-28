"use client";

/**
 * The mark on its volt tile: the badge that sits beside the wordmark.
 *
 * Idle: a narrow band of light crosses the tile every few seconds. Hover (of
 * the badge or the link around it): the tile lifts toward the light, the path
 * redraws from its tail and the node lands at the end of it. Reduced motion
 * gets the still badge, with only the glow crossfading on hover.
 */

import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";
import { Mark } from "./Mark";

export function BrandBadge({ className, markClassName }: { className?: string; markClassName?: string }) {
  const reduce = useReducedMotionSafe();
  return (
    <span
      aria-hidden
      data-motion={reduce ? "off" : "on"}
      className={cn(
        "brand-badge grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-primary text-primary-foreground",
        className,
      )}
    >
      <Mark className={cn("h-[18px] w-[18px]", markClassName)} />
    </span>
  );
}
