import { cn } from "@/lib/utils";
import { MARK_NODE, MARK_PATH, MARK_SIZE, MARK_STROKE } from "./geometry";

/**
 * The SkillStreak mark as inline SVG. Takes its colour from `currentColor`.
 * Geometry lives in ./geometry; nothing else in the app should hand-draw it.
 */
export function Mark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox={`0 0 ${MARK_SIZE} ${MARK_SIZE}`}
      fill="none"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("h-4 w-4", className)}
    >
      <path
        className="brand-mark-path"
        d={MARK_PATH}
        pathLength={1}
        stroke="currentColor"
        strokeWidth={MARK_STROKE}
        strokeLinejoin="miter"
      />
      <circle className="brand-mark-node" cx={MARK_NODE.cx} cy={MARK_NODE.cy} r={MARK_NODE.r} fill="currentColor" />
    </svg>
  );
}
