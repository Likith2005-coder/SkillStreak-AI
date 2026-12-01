"use client";

/**
 * Chapter "The streak": the last twelve weeks as a field of days.
 *
 * Cine screens: the field lies on a tilted plane in 3D. Every day the learner
 * did something is a lit ember column, taller the more they did. As the
 * chapter scrolls in, the columns grow out of the plane and the camera swings
 * round it (one transform on the plane: rotateX, rotateZ and a Z scale that
 * raises every column at once). Phones and reduced motion: the same field
 * flat, as a heat grid.
 *
 * Beside it: one large figure (days active in the window) and a plain spec
 * list. The current streak itself lives in the Today panel, so it is not
 * repeated here.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion, useMotionTemplate, useTransform } from "framer-motion";
import { fetchHeatmap, type HeatmapData, type Streak } from "@/lib/api";
import { useCountUp } from "@/hooks/useCountUp";
import { cn } from "@/lib/utils";
import { useCine, useScrollRange } from "./stage";

const WEEKS = 12;
const TILE = 26;
const GAP = 7;
const PITCH = TILE + GAP;
const HEIGHTS = [0, 14, 26, 40];

type Cell = { key: string; col: number; row: number; count: number; level: number; today: boolean; future: boolean };

function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Twelve week-columns (Mon to Sun rows) ending with the current week. */
function buildField(data: HeatmapData | null) {
  const counts = new Map((data?.days ?? []).map((d) => [d.date.slice(0, 10), d.count]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dow = (today.getDay() + 6) % 7; // Monday = 0
  const start = new Date(today);
  start.setDate(today.getDate() - dow - (WEEKS - 1) * 7);
  const cells: Cell[] = [];
  let active = 0;
  let thisWeek = 0;
  for (let col = 0; col < WEEKS; col++) {
    for (let row = 0; row < 7; row++) {
      const d = new Date(start);
      d.setDate(start.getDate() + col * 7 + row);
      const key = isoDay(d);
      const count = counts.get(key) ?? 0;
      const future = d.getTime() > today.getTime();
      const level = count <= 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : 3;
      if (count > 0) {
        active++;
        if (col === WEEKS - 1) thisWeek++;
      }
      cells.push({ key, col, row, count, level, today: d.getTime() === today.getTime(), future });
    }
  }
  return { cells, active, thisWeek };
}

export function StreakField({ streak }: { streak: Streak | null }) {
  const cine = useCine();
  const [data, setData] = useState<HeatmapData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchHeatmap()
      .then((h) => !cancelled && setData(h))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const field = useMemo(() => buildField(data), [data]);
  const ready = data !== null || failed;
  const shownActive = useCountUp(ready ? field.active : 0, 900);
  const best = streak?.longestStreak ?? 0;

  const specs: Array<[string, string]> = [
    ["Best run", streak ? `${best} day${best === 1 ? "" : "s"}` : "…"],
    ["This week", ready ? `${field.thisWeek} of 7 days` : "…"],
    ["Lessons and quizzes logged", data ? data.totalActions.toLocaleString() : ready ? "0" : "…"],
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
      <div>
        <p className="flex items-baseline gap-3">
          <span className="font-display text-[clamp(4rem,9vw,6.5rem)] tabular-nums leading-[0.85] text-energy [text-shadow:0_0_42px_hsl(var(--energy)/0.45)]">
            {shownActive}
          </span>
          <span className="max-w-[9rem] text-sm font-medium leading-snug text-foreground">
            day{field.active === 1 ? "" : "s"} active in the last 12 weeks
          </span>
        </p>
        <dl className="mt-7 divide-y divide-white/[0.06] border-y border-white/[0.06]">
          {specs.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">{k}</dt>
              <dd className="font-mono text-sm tabular-nums text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 max-w-[44ch] text-sm leading-relaxed text-muted-foreground">
          {field.active === 0
            ? "The field is dark for now. Finish one topic and today lights up."
            : "Each lit day is one you showed up. A taller column means more lessons and quizzes that day."}
        </p>
      </div>

      {cine ? <Field3D cells={field.cells} /> : <FieldFlat cells={field.cells} />}
    </div>
  );
}

/* ── 3D field ───────────────────────────────────────────────────────── */

const W = WEEKS * PITCH - GAP;
const H = 7 * PITCH - GAP;

function Field3D({ cells }: { cells: Cell[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // Tied straight to scroll position. (A spring on top of this was measured
  // at 10ms+ of extra style work per frame while it settled.)
  const p = useScrollRange(ref, ["start", 0.95], ["start", 0.25]);
  const rx = useTransform(p, [0, 1], [68, 56]);
  const rz = useTransform(p, [0, 1], [-58, -36]);
  const grow = useTransform(p, [0.1, 1], [0.02, 1], { clamp: true });
  const lift = useTransform(p, [0, 1], [40, 0]);
  const transform = useMotionTemplate`translate3d(-50%, -50%, 0) translateY(${lift}px) rotateX(${rx}deg) rotateZ(${rz}deg) scale3d(1.42, 1.42, ${grow})`;

  return (
    <div ref={ref} className="relative h-[420px] [perspective:1300px]" role="img" aria-label="Activity over the last 12 weeks">
      {/* light under the field */}
      <div
        aria-hidden
        className="absolute left-1/2 top-[58%] h-[260px] w-[560px] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,hsl(var(--energy)/0.16),transparent)]"
      />
      <motion.div
        aria-hidden
        className="absolute left-1/2 top-[52%] [transform-style:preserve-3d]"
        style={{ width: W, height: H, transform }}
      >
        {/* the plane */}
        <div className="absolute -inset-5 rounded-2xl border border-white/[0.07] bg-white/[0.015]" />
        {/* Every unlit day in one SVG: one layer, instead of a 3D element each. */}
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 overflow-visible">
          {cells
            .filter((c) => c.level === 0)
            .map((c) => (
              <rect
                key={c.key}
                x={c.col * PITCH + (c.today ? 0.5 : 0)}
                y={c.row * PITCH + (c.today ? 0.5 : 0)}
                width={TILE - (c.today ? 1 : 0)}
                height={TILE - (c.today ? 1 : 0)}
                rx={5}
                fill={c.today ? "none" : c.future ? "rgb(255 255 255 / 0.015)" : "rgb(255 255 255 / 0.075)"}
                stroke={c.today ? "hsl(var(--energy) / 0.8)" : undefined}
                strokeDasharray={c.today ? "3 3" : undefined}
              />
            ))}
        </svg>
        {cells.map((c) => {
          if (c.level === 0) return null;
          const pos: CSSProperties = { left: c.col * PITCH, top: c.row * PITCH, width: TILE, height: TILE };
          const h = HEIGHTS[c.level];
          return (
            <span key={c.key} style={pos} className="absolute [transform-style:preserve-3d]">
              {/* front face: stands up from the near edge */}
              <span
                className="story-col-front absolute left-0 top-full origin-top"
                style={{ width: TILE, height: h, transform: "rotateX(90deg)" }}
              />
              {/* left face */}
              <span
                className="story-col-side absolute top-0 origin-right"
                style={{ left: -h, width: h, height: TILE, transform: "rotateY(90deg)" }}
              />
              {/* top face */}
              <span
                className={cn("story-col-top absolute inset-0 rounded-[3px]", c.today && "story-col-today")}
                style={{ transform: `translateZ(${h}px)` }}
              />
            </span>
          );
        })}
      </motion.div>
      <p className="label-mono absolute bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap text-muted-foreground">
        12 weeks ago <span aria-hidden className="mx-2 text-white/30">→</span> today
      </p>
    </div>
  );
}

/* ── Flat field (phones, reduced motion) ────────────────────────────── */

const FLAT = ["bg-white/[0.05]", "bg-energy/40", "bg-energy/70", "bg-energy shadow-[0_0_10px_hsl(var(--energy)/0.6)]"];

function FieldFlat({ cells }: { cells: Cell[] }) {
  return (
    <div className="card-chunky p-4 sm:p-5">
      <div
        role="img"
        aria-label="Activity over the last 12 weeks"
        className="grid grid-flow-col grid-cols-[repeat(12,minmax(0,1fr))] grid-rows-[repeat(7,auto)] gap-1.5"
      >
        {cells.map((c) => (
          <span
            key={c.key}
            className={cn(
              "aspect-square rounded-[4px]",
              c.today && c.level === 0
                ? "border border-dashed border-energy/80"
                : c.future
                  ? "bg-white/[0.015]"
                  : FLAT[c.level],
            )}
          />
        ))}
      </div>
      <p className="label-mono mt-3 flex justify-between text-muted-foreground">
        <span>12 weeks ago</span>
        <span>Today</span>
      </p>
    </div>
  );
}
