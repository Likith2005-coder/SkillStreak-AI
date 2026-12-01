"use client";

/**
 * The dashboard story's staging: how a chapter enters, holds and leaves.
 *
 * - useCine(): true on screens with room for the 3D staging (the `cine`
 *   breakpoint: 1024px wide and 640px tall) when motion is allowed. Everything
 *   heavy (perspective, pinning, scroll-linked camera moves) hangs off this;
 *   phones and reduced motion get the same content laid flat.
 * - Chapter: a titled section. On cine screens its body is on a camera: it
 *   swings up from a tilt as it enters, sits flat while you read it and tips
 *   away as it leaves, with a ghost chapter numeral drifting behind at a
 *   slower speed. On phones the body rises once as it enters (transform and
 *   opacity only). Under reduced motion it is simply there.
 * - ChapterRail: a chapter index down the right edge of wide screens.
 *
 * Scroll: every scene reads one shared motion value (`window.scrollY`, one
 * passive listener) through useScrollRange(), which maps it onto a range
 * measured from layout once (and again on resize or when the page's height
 * changes). Nothing is measured per frame; transforms go straight to the DOM
 * with no React renders. A chapter that is flat and on screen writes nothing.
 * (framer's own `useScroll({ target })` re-measured every target on every
 * scroll event: about 9 ms of script per frame with twenty of them.)
 */

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { motion, motionValue, useMotionValue, useTransform, type MotionValue } from "framer-motion";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";

export const EASE = [0.22, 1, 0.36, 1] as const;

const CINE_QUERY = "(min-width: 1024px) and (min-height: 640px)";
function subscribeCine(onChange: () => void) {
  const mq = window.matchMedia(CINE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Room and permission for the 3D staging. */
export function useCine(): boolean {
  const reduce = useReducedMotionSafe();
  const wide = useSyncExternalStore(
    subscribeCine,
    () => window.matchMedia(CINE_QUERY).matches,
    () => false,
  );
  return wide && !reduce;
}

/* ── Scroll ─────────────────────────────────────────────────────────── */

const pageY = motionValue(0);
const measurers = new Set<() => void>();
let users = 0;
let pending = 0;
let observer: ResizeObserver | null = null;
const onScroll = () => pageY.set(window.scrollY);
const remeasure = () => {
  if (pending) return;
  pending = requestAnimationFrame(() => {
    pending = 0;
    measurers.forEach((m) => m());
  });
};
function subscribeScroll(measure: () => void) {
  measurers.add(measure);
  if (users++ === 0) {
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", remeasure, { passive: true });
    // The page grows as data lands: every range below it has moved.
    observer = new ResizeObserver(remeasure);
    observer.observe(document.body);
    onScroll();
  }
  return () => {
    measurers.delete(measure);
    if (--users === 0) {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", remeasure);
      observer?.disconnect();
      observer = null;
      cancelAnimationFrame(pending);
      pending = 0;
    }
  };
}

/** An element edge meeting a height in the viewport (0 = top, 1 = bottom). */
export type Edge = readonly ["start" | "end", number];

/**
 * 0→1 as the page scrolls from `from` to `to`, clamped. E.g.
 * `(["start", 1], ["end", 0])` runs while the element crosses the screen.
 * Positions come from layout (offsetTop), so transforms on ancestors (the
 * chapter camera) don't disturb them.
 */
export function useScrollRange(ref: RefObject<HTMLElement>, from: Edge, to: Edge): MotionValue<number> {
  const range = useRef({ a: 0, b: 0 });
  const tick = useMotionValue(0);
  const [fe, ff] = from;
  const [te, tf] = to;
  useEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (!el) return;
      let top = 0;
      for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
      const h = el.offsetHeight;
      const vh = window.innerHeight;
      range.current = { a: top + (fe === "end" ? h : 0) - ff * vh, b: top + (te === "end" ? h : 0) - tf * vh };
      tick.set(tick.get() + 1);
    };
    measure();
    return subscribeScroll(measure);
  }, [ref, tick, fe, ff, te, tf]);
  return useTransform([pageY, tick], ([y]: number[]) => {
    const { a, b } = range.current;
    if (a === b) return 0;
    return Math.min(1, Math.max(0, (y - a) / (b - a)));
  });
}

/* ── Chapter ────────────────────────────────────────────────────────── */

export type ChapterMeta = { id: string; label: string };

export function Chapter({
  id,
  index,
  total,
  label,
  title,
  accent,
  lead,
  narrate,
  narrateMood,
  action,
  camera = "scroll",
  children,
}: {
  id: string;
  /** 1-based chapter number. */
  index: number;
  total: number;
  /** Short name: the rail and the kicker. */
  label: string;
  title: string;
  /** One serif-accent word after the title (used sparingly). */
  accent?: string;
  lead?: ReactNode;
  /** What SignalBot says as this chapter crosses the middle of the screen. */
  narrate?: string;
  narrateMood?: string;
  action?: ReactNode;
  /**
   * "scroll": the camera move is tied to scroll position (cine screens).
   * "once": a one-off rise as it enters; for the last chapters, which may
   * never scroll far enough to finish a scroll-linked move. "none": the body
   * stages itself (the pinned road).
   */
  camera?: "scroll" | "once" | "none";
  children: ReactNode;
}) {
  const reduce = useReducedMotionSafe();
  const cine = useCine();
  const ref = useRef<HTMLElement>(null);
  const hid = `ch-${id}-h`;
  const num = String(index).padStart(2, "0");

  return (
    <section
      ref={ref}
      id={`ch-${id}`}
      data-chapter={id}
      data-chapter-label={label}
      data-narrate={narrate}
      data-narrate-mood={narrateMood}
      aria-labelledby={hid}
      className="relative scroll-mt-24 pt-20 sm:pt-24 lg:pt-36"
    >
      {cine && <GhostNumeral target={ref} num={num} />}

      <motion.div
        className="relative mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 lg:mb-10"
        initial={reduce ? false : "hidden"}
        whileInView={reduce ? undefined : "show"}
        viewport={{ once: true, margin: "0px 0px -10% 0px" }}
        transition={{ staggerChildren: 0.07 }}
      >
        <div className="min-w-0 max-w-[46rem]">
          <motion.p
            className="label-mono flex items-center gap-3 text-muted-foreground"
            variants={{ hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.6 } } }}
          >
            <span className="tabular-nums">
              <span className="text-primary">{num}</span> / {String(total).padStart(2, "0")}
            </span>
            <motion.span
              aria-hidden
              className="h-px w-14 origin-left bg-gradient-to-r from-primary/60 to-transparent"
              variants={{ hidden: { scaleX: 0 }, show: { scaleX: 1, transition: { duration: 0.9, ease: EASE } } }}
            />
            <span>{label}</span>
          </motion.p>
          <h2
            id={hid}
            className="mt-4 font-display text-[clamp(2rem,4.6vw,3.5rem)] leading-[1] text-foreground [text-wrap:balance]"
          >
            {title.split(" ").map((w, i) => (
              <span key={i} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                <motion.span
                  className="inline-block"
                  variants={{ hidden: { y: "108%" }, show: { y: "0%", transition: { duration: 0.75, ease: EASE } } }}
                >
                  {w}
                </motion.span>
                {" "}
              </span>
            ))}
            {accent && (
              <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                <motion.span
                  className="inline-block font-serif-accent text-primary text-glow"
                  variants={{ hidden: { y: "108%" }, show: { y: "0%", transition: { duration: 0.75, ease: EASE } } }}
                >
                  {accent}
                </motion.span>
              </span>
            )}
          </h2>
          {lead && (
            <motion.p
              className="mt-4 max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base"
              variants={{
                hidden: { opacity: 0, y: 10 },
                show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
              }}
            >
              {lead}
            </motion.p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </motion.div>

      {reduce || camera === "none" ? (
        <div className="relative">{children}</div>
      ) : cine && camera === "scroll" ? (
        <CameraBody target={ref}>{children}</CameraBody>
      ) : (
        <motion.div
          className="relative origin-[50%_0%]"
          // One-off and compositor-only: the body tips up into place.
          initial={{ opacity: 0, y: 36, rotateX: 16, scale: 0.95, transformPerspective: 900 }}
          whileInView={{ opacity: 1, y: 0, rotateX: 0, scale: 1, transformPerspective: 900 }}
          viewport={{ once: true, margin: "0px 0px -6% 0px" }}
          transition={{ duration: 0.8, ease: EASE }}
        >
          {children}
        </motion.div>
      )}
    </section>
  );
}

/**
 * The scroll-linked camera. `a` runs 0→1 while the chapter's body climbs
 * from the bottom of the screen to reading height; `b` runs 0→1 as its end
 * leaves through the top. Flat (identity) everywhere in between.
 */
function CameraBody({ target, children }: { target: RefObject<HTMLElement>; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const a = useScrollRange(body, ["start", 1.02], ["start", 0.62]);
  const b = useScrollRange(target, ["end", 0.42], ["end", -0.05]);
  const rotateX = useTransform([a, b], ([x, y]: number[]) => (1 - x) * 22 - y * 12);
  const scale = useTransform([a, b], ([x, y]: number[]) => 0.9 + 0.1 * x - 0.06 * y);
  const y = useTransform(a, [0, 1], [70, 0]);
  // Never fully invisible: a chapter you tab into is readable before it lands.
  const opacity = useTransform([a, b], ([x, y]: number[]) => Math.max(0.3, 0.3 + 0.7 * x - 0.6 * y));
  return (
    <div ref={body} className="relative [perspective:1500px]">
      <motion.div className="origin-[50%_20%] will-change-transform" style={{ rotateX, scale, y, opacity }}>
        {children}
      </motion.div>
    </div>
  );
}

/** A huge outlined chapter number on a deeper plane: it drifts slower than the page. */
function GhostNumeral({ target, num }: { target: RefObject<HTMLElement>; num: string }) {
  const p = useScrollRange(target, ["start", 1], ["end", 0]);
  const y = useTransform(p, [0, 1], [140, -140]);
  return (
    <motion.span
      aria-hidden
      style={{ y }}
      className="story-ghost pointer-events-none absolute -top-2 right-[-1%] -z-10 select-none font-display text-[clamp(11rem,22vw,19rem)] leading-none tabular-nums"
    >
      {num}
    </motion.span>
  );
}

/* ── Chapter rail ───────────────────────────────────────────────────── */

/**
 * The story's index on very wide screens: a dot per chapter down the right
 * edge, the current one lit and named. Observer-driven; a click scrolls to
 * the chapter.
 */
export function ChapterRail({ chapters }: { chapters: ChapterMeta[] }) {
  const reduce = useReducedMotionSafe();
  const [active, setActive] = useState(chapters[0]?.id ?? "");
  const ids = chapters.map((c) => c.id).join("|");

  useEffect(() => {
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => seen.set((e.target as HTMLElement).dataset.chapter ?? "", e.isIntersecting));
        // The last chapter crossing the middle band wins.
        const order = ids.split("|");
        for (let i = order.length - 1; i >= 0; i--) {
          if (seen.get(order[i])) {
            setActive(order[i]);
            return;
          }
        }
      },
      { rootMargin: "-46% 0px -46% 0px" },
    );
    document.querySelectorAll<HTMLElement>("[data-chapter]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids]);

  const go = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-chapter="${id}"]`);
    if (!el) return;
    if (id === chapters[0].id) window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    else el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <nav
      aria-label="Dashboard chapters"
      className="fixed right-3 top-1/2 z-20 hidden -translate-y-1/2 min-[1400px]:block"
    >
      <ol className="flex flex-col items-end gap-1">
        {chapters.map((c) => {
          const on = c.id === active;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => go(c.id)}
                aria-current={on ? "true" : undefined}
                className="focus-ring group flex h-7 items-center gap-2.5 rounded-md pl-2 pr-1"
              >
                <span
                  className={cn(
                    "font-mono text-[10px] uppercase tracking-[0.14em] transition-[opacity,transform,color] duration-300 motion-reduce:transition-none",
                    on
                      ? "translate-x-0 text-foreground opacity-100"
                      : "translate-x-1 text-muted-foreground opacity-0 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100",
                  )}
                >
                  {c.label}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "h-px transition-[width,background-color,box-shadow] duration-300 motion-reduce:transition-none",
                    on
                      ? "w-7 bg-primary shadow-[0_0_10px_hsl(var(--primary))]"
                      : "w-3.5 bg-white/25 group-hover:w-5 group-hover:bg-white/60",
                  )}
                />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
