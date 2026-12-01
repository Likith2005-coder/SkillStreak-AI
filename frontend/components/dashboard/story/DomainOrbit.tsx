"use client";

/**
 * Chapter "Nine domains": every domain the learner can take, as a system
 * in orbit around the brand mark.
 *
 * Cine screens: two tilted rings in 3D with a domain standing on each stop,
 * its rim filled to the learner's progress in the domain's own colour.
 * Scrolling turns the whole system: one rotateZ on the tilted group, and each
 * disc turns back by the same angle so it keeps facing the camera (ten small
 * transform writes; fanning the angle out through a CSS variable was measured
 * at 10 ms or more of style recalculation per frame). Beside it, the same nine as a plain list with the
 * numbers. Hovering a row lights its disc and the other way round.
 *
 * Phones and reduced motion: the existing progress-ring cards in a grid.
 */

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, useMotionTemplate, useTransform, type MotionValue } from "framer-motion";
import type { DomainProgressTile } from "@/lib/api";
import { DomainIcon } from "@/components/shared/DomainIcon";
import { DomainProgressRing } from "@/components/progress/DomainProgressRing";
import { Mark } from "@/components/brand/Mark";
import { hexFor, styleFor } from "@/lib/domain-style";
import { cn } from "@/lib/utils";
import { useCine, useScrollRange } from "./stage";

const TILT = 56;
const INNER = 158;
const OUTER = 292;

export function DomainOrbit({ tiles }: { tiles: DomainProgressTile[] | null }) {
  const cine = useCine();
  if (!tiles) {
    return (
      <div aria-hidden className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="card-chunky h-[124px] animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
    );
  }
  if (!cine) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile, i) => (
          <DomainProgressRing key={tile.slug} tile={tile} index={i} />
        ))}
      </div>
    );
  }
  return <Orbit tiles={tiles} />;
}

function Orbit({ tiles }: { tiles: DomainProgressTile[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState<string | null>(null);
  const p = useScrollRange(ref, ["start", 1], ["end", 0]);
  const th = useTransform(p, [0, 1], [-70, 110]);
  const transform = useMotionTemplate`rotateX(${TILT}deg) rotateZ(${th}deg)`;

  // The inner ring takes four, the outer the rest.
  const innerCount = Math.min(4, Math.max(0, tiles.length - 5));
  const placed = tiles.map((tile, i) => {
    const inner = i < innerCount;
    const n = inner ? innerCount : tiles.length - innerCount;
    const k = inner ? i : i - innerCount;
    const a = (k / n) * Math.PI * 2 + (inner ? 0.63 : 0);
    const r = inner ? INNER : OUTER;
    return { tile, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });

  return (
    <div className="grid grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] items-center gap-10">
      <ul className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
        {tiles.map((t) => {
          const s = styleFor(t.color);
          const [hex] = hexFor(t.color);
          const pct = t.total > 0 ? (t.done / t.total) * 100 : 0;
          return (
            <li key={t.slug}>
              <Link
                href={`/domains/${t.slug}`}
                onPointerEnter={() => setHot(t.slug)}
                onPointerLeave={() => setHot((h) => (h === t.slug ? null : h))}
                onFocus={() => setHot(t.slug)}
                onBlur={() => setHot((h) => (h === t.slug ? null : h))}
                className={cn(
                  "focus-ring group -mx-3 flex min-h-[46px] items-center gap-3 rounded-lg px-3 transition-colors duration-200",
                  hot === t.slug ? "bg-white/[0.05]" : "hover:bg-white/[0.04]",
                )}
              >
                <DomainIcon name={t.icon} className={cn("h-4 w-4 shrink-0", s.text)} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{t.name}</span>
                <span aria-hidden className="hidden h-1 w-24 shrink-0 overflow-hidden rounded-full bg-white/[0.07] xl:block">
                  <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: hex }} />
                </span>
                <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                  <span className={cn(t.done > 0 && "text-foreground")}>{t.done}</span> / {t.total}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div ref={ref} className="relative h-[560px] [perspective:1500px] [perspective-origin:50%_40%]">
        <div
          aria-hidden
          className="absolute left-1/2 top-1/2 h-[420px] w-[720px] max-w-full -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,hsl(var(--aurora-1)/0.16),hsl(var(--aurora-2)/0.05)_60%,transparent)]"
        />
        <motion.div
          className="absolute left-1/2 top-[54%] h-0 w-0 [transform-style:preserve-3d]"
          style={{ transform }}
        >
          {/* the rings, lying on the plane */}
          {[INNER, OUTER].map((r) => (
            <span
              key={r}
              aria-hidden
              className="absolute rounded-full border border-white/[0.11]"
              style={{ width: r * 2, height: r * 2, left: -r, top: -r }}
            />
          ))}
          <span
            aria-hidden
            className="absolute rounded-full border border-dashed border-primary/25"
            style={{ width: 84, height: 84, left: -42, top: -42 }}
          />

          {/* the mark at the centre */}
          <Upright th={th} x={0} y={0}>
            <span
              aria-hidden
              className="absolute bottom-0 left-[-34px] grid h-[68px] w-[68px] place-items-center text-primary [filter:drop-shadow(0_0_16px_hsl(var(--primary)/0.7))]"
            >
              <Mark className="h-full w-full" />
            </span>
          </Upright>

          {placed.map(({ tile, x, y }) => {
            const [hex] = hexFor(tile.color);
            const pct = tile.total > 0 ? (tile.done / tile.total) * 100 : 0;
            const on = hot === tile.slug;
            return (
              <Upright key={tile.slug} th={th} x={x} y={y}>
                <Link
                  href={`/domains/${tile.slug}`}
                  aria-label={`${tile.name}: ${tile.done} of ${tile.total} topics`}
                  onPointerEnter={() => setHot(tile.slug)}
                  onPointerLeave={() => setHot((h) => (h === tile.slug ? null : h))}
                  onFocus={() => setHot(tile.slug)}
                  onBlur={() => setHot((h) => (h === tile.slug ? null : h))}
                  className="focus-ring group absolute bottom-0 left-[-60px] flex w-[120px] flex-col items-center rounded-xl"
                >
                  <span
                    className={cn(
                      "grid h-[62px] w-[62px] place-items-center rounded-full p-[3px] transition-transform duration-300 motion-reduce:transition-none",
                      on ? "scale-[1.18]" : "group-hover:scale-110",
                    )}
                    style={{
                      background: `conic-gradient(${hex} ${pct}%, rgb(255 255 255 / 0.12) 0)`,
                      boxShadow: on || tile.done > 0 ? `0 0 ${on ? 30 : 16}px ${hex}${on ? "cc" : "66"}` : undefined,
                    }}
                  >
                    <span className="grid h-full w-full place-items-center rounded-full bg-[hsl(228_18%_6%)]">
                      <DomainIcon
                        name={tile.icon}
                        className={cn("h-6 w-6", tile.done > 0 || on ? styleFor(tile.color).text : "text-muted-foreground")}
                      />
                    </span>
                  </span>
                  <span
                    className={cn(
                      "mt-1.5 max-w-full truncate text-xs font-semibold transition-colors duration-200",
                      on ? "text-foreground" : "text-foreground/80",
                    )}
                  >
                    {tile.name}
                  </span>
                </Link>
              </Upright>
            );
          })}
        </motion.div>
      </div>
    </div>
  );
}

/** Stands at (x, y) on the turning plane, turned back to face the camera. */
function Upright({ th, x, y, children }: { th: MotionValue<number>; x: number; y: number; children: ReactNode }) {
  const transform = useTransform(
    th,
    (v) => `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotateZ(${(-v).toFixed(2)}deg) rotateX(-${TILT}deg)`,
  );
  return (
    <motion.span className="absolute left-0 top-0 origin-top-left" style={{ transform }}>
      {children}
    </motion.span>
  );
}
