"use client";

/**
 * Chapter "The path": the learner's real roadmap as a road they travel.
 *
 * Cine screens: the chapter pins for about one and a half screens. A road
 * runs away from the camera in perspective; the topics around where the
 * learner is stand on it as markers (cleared ones lit volt with their best
 * score, the current one under a pillar of light, the ones ahead dim in the
 * fog). Scrolling drives the camera down the road from a few topics back to
 * "you are here", while the left column names the topic being passed. One
 * transform on the road plane plus one CSS variable; the markers fade past
 * the lens with CSS `calc()` off that variable, so nothing runs per marker
 * in JS.
 *
 * Phones, short windows and reduced motion: the same topics as a lit
 * vertical trail, no pinning.
 *
 * Nothing here is gated on the animation: the Continue button is in the
 * left column from the first frame, and every marker is a real link.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { motion, useMotionTemplate, useMotionValueEvent, useTransform } from "framer-motion";
import { ArrowRight, Check, Play } from "lucide-react";
import { fetchDomainProgress, type DomainProgressDetail, type ProgressOverview } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";
import { EASE, useCine, useScrollRange } from "./stage";

type Topic = DomainProgressDetail["topics"][number];
type Stop = {
  key: string;
  title: string;
  href: string;
  state: "done" | "current" | "ahead";
  note: string;
};

const BACK = 5; // topics behind the current one that the trip starts from
const AHEAD = 4; // topics shown beyond it
const STEP = 170; // road distance between markers, px
const PHASE: Record<Topic["phase"], string> = { foundations: "Foundations", core: "Core", advanced: "Advanced" };

/** A brand-new learner has no roadmap yet: the road is the product's own loop. */
const FIRST_STEPS: Stop[] = [
  { key: "s1", title: "Pick a domain", href: "/domains", state: "current", note: "9 to choose from" },
  { key: "s2", title: "Read the first lesson", href: "/domains", state: "ahead", note: "Ask the tutor anything" },
  { key: "s3", title: "Pass the quiz", href: "/domains", state: "ahead", note: "3 of 5 clears a topic" },
  { key: "s4", title: "Come back tomorrow", href: "/domains", state: "ahead", note: "That starts the streak" },
];

function useStops(overview: ProgressOverview | null) {
  const rec = overview?.recommended ?? null;
  const [detail, setDetail] = useState<DomainProgressDetail | null>(null);
  const slug = rec?.domain.slug;
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    fetchDomainProgress(slug)
      .then((d) => !cancelled && setDetail(d))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return useMemo(() => {
    if (!overview) return null; // still loading
    if (!rec) return { stops: FIRST_STEPS, current: 0, done: 0, total: 0, phase: null as string | null };
    if (!detail || detail.domain.slug !== rec.domain.slug) return null;
    const topics = [...detail.topics].sort((a, b) => a.orderIndex - b.orderIndex);
    const at = Math.max(0, topics.findIndex((t) => t.id === rec.topicId));
    const from = Math.max(0, at - BACK);
    const slice = topics.slice(from, at + AHEAD + 1);
    const stops: Stop[] = slice.map((t, k) => {
      const i = from + k;
      const state: Stop["state"] = i === at ? "current" : t.status === "completed" ? "done" : "ahead";
      return {
        key: t.id,
        title: t.title,
        href: `/topic/${t.id}`,
        state,
        note:
          state === "current"
            ? "You are here"
            : state === "done"
              ? t.bestScore !== null
                ? `Cleared · best ${t.bestScore}/5`
                : "Cleared"
              : `Topic ${i + 1} · ${PHASE[t.phase]}`,
      };
    });
    return {
      stops,
      current: at - from,
      done: detail.totals.topicsCompleted,
      total: detail.totals.topicsAvailable,
      phase: PHASE[topics[at]?.phase ?? "foundations"],
    };
  }, [overview, rec, detail]);
}

export function PathRoad({ overview }: { overview: ProgressOverview | null }) {
  const cine = useCine();
  const data = useStops(overview);
  const rec = overview?.recommended ?? null;

  if (!data) {
    return (
      <div aria-hidden className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="space-y-3">
          <div className="h-10 w-4/5 animate-pulse rounded-lg bg-white/[0.06] motion-reduce:animate-none" />
          <div className="h-4 w-3/5 animate-pulse rounded bg-white/[0.05] motion-reduce:animate-none" />
          <div className="!mt-6 h-12 w-44 animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none" />
        </div>
        <div className="card-chunky h-[320px] animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  const copy: CopyProps = {
    domain: rec?.domain.name ?? null,
    done: data.done,
    total: data.total,
    phase: data.phase,
    current: data.stops[data.current],
    roadmapHref: rec ? `/domains/${rec.domain.slug}` : null,
  };

  return cine ? <Road3D data={data} copy={copy} /> : <Trail stops={data.stops} copy={<PathCopy {...copy} />} />;
}

/* ── Left column ────────────────────────────────────────────────────── */

type CopyProps = {
  domain: string | null;
  done: number;
  total: number;
  phase: string | null;
  current: Stop;
  roadmapHref: string | null;
  /** The marker the camera is passing (the 3D road only). */
  passing?: Stop | null;
};

function PathCopy({ domain, done, total, phase, current, roadmapHref, passing }: CopyProps) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="min-w-0">
      {domain ? (
        <>
          <p className="text-sm font-medium text-primary">{domain}</p>
          <p className="mt-2 font-display text-[clamp(1.6rem,2.6vw,2.25rem)] leading-[1.08] text-foreground [text-wrap:balance]">
            {done === 0 ? `${total} topics ahead. This is the first.` : `${done} of ${total} topics behind you.`}
          </p>
          <div
            className="mt-5 h-1.5 max-w-sm overflow-hidden rounded-full bg-white/[0.06]"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${domain}: ${done} of ${total} topics cleared`}
          >
            <div
              className="h-full rounded-full bg-primary shadow-[0_0_12px_hsl(var(--primary)/0.7)]"
              style={{ width: `${Math.max(pct, done > 0 ? 2 : 0)}%` }}
            />
          </div>
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            {pct}% of the roadmap{phase ? ` · ${phase} phase` : ""}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm font-medium text-primary">No roadmap yet</p>
          <p className="mt-2 font-display text-[clamp(1.6rem,2.6vw,2.25rem)] leading-[1.08] text-foreground [text-wrap:balance]">
            Every road here starts with one choice.
          </p>
          <p className="mt-3 max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
            Pick one of the 9 domains and it lays the topics out in order. The first one takes a few minutes.
          </p>
        </>
      )}

      {/* The topic the camera is passing (cine only; the trail shows them all). */}
      {passing !== undefined && (
        <div className="mt-7 min-h-[4.5rem] border-l border-white/10 pl-4" aria-live="off">
          <p className="label-mono text-muted-foreground">{passing ? passing.note : " "}</p>
          <p
            key={passing?.key}
            className="story-swap mt-1.5 max-w-[26ch] font-display text-lg leading-snug text-foreground [text-wrap:balance]"
          >
            {passing?.title}
          </p>
        </div>
      )}

      <div className="mt-7 flex flex-wrap items-center gap-3" data-bot-avoid="">
        <Button asChild size="lg">
          <Link href={current.href}>
            {domain ? "Continue this topic" : "Browse domains"} <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.5} />
          </Link>
        </Button>
        {roadmapHref && (
          <Button asChild variant="outline" size="lg">
            <Link href={roadmapHref}>Full roadmap</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/* ── The 3D road ────────────────────────────────────────────────────── */

type RoadData = { stops: Stop[]; current: number };

function Road3D({ data, copy }: { data: RoadData; copy: CopyProps }) {
  const { stops, current } = data;
  const track = useRef<HTMLDivElement>(null);
  // Pinned from the moment the track reaches the nav to when its end reaches
  // the bottom of the screen.
  const scrollYProgress = useScrollRange(track, ["start", 0], ["end", 1]);

  // Camera position along the road, in marker units. The trip starts one
  // marker before the first stop and ends parked in front of the current one.
  const from = current > 0 ? -0.6 : -1.1;
  const t = useTransform(scrollYProgress, [0, 0.9], [from, current], { clamp: true });
  const travel = useTransform(t, (v) => v * STEP);
  const tilt = useTransform(scrollYProgress, [0, 0.9], [66, 58], { clamp: true });
  const sway = useTransform(scrollYProgress, [0, 0.45, 0.9], [-3.5, 2.5, 0], { clamp: true });
  const transform = useMotionTemplate`rotateX(${tilt}deg) rotateZ(${sway}deg) translateY(${travel}px)`;
  const horizon = useTransform(scrollYProgress, [0, 1], [0, -26]);

  // The left column names the marker nearest the camera. Changes a handful
  // of times over the whole trip, so this is the only React state involved.
  const [near, setNear] = useState(Math.max(0, Math.min(current, Math.round(from + 0.9))));
  useMotionValueEvent(t, "change", (v) => {
    const k = Math.max(0, Math.min(current, Math.round(v + 0.45)));
    setNear((prev) => (prev === k ? prev : k));
  });

  const length = (stops.length + 3) * STEP;
  const lit = (current + 1.25) * STEP;

  return (
    <div ref={track} className="relative" style={{ height: `calc(${Math.min(260, 150 + current * 22)}vh)` }}>
      <div className="sticky top-16 flex h-[calc(100vh-4rem)] items-start pt-6">
        <div className="grid w-full grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-center gap-10">
          <PathCopy {...copy} passing={stops[near] ?? null} />

          <div className="relative h-[min(calc(100vh-8.5rem),720px)] overflow-hidden rounded-[1.1rem] border border-white/[0.06] bg-[hsl(228_22%_3%)] [perspective:880px] [perspective-origin:50%_10%]">
            {/* sky: a light on the horizon the road runs into */}
            <motion.div aria-hidden className="absolute inset-x-0 top-0 h-[55%]" style={{ y: horizon }}>
              <div className="absolute left-1/2 top-[-6%] h-[300px] w-[620px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,hsl(var(--aurora-2)/0.34),hsl(var(--aurora-1)/0.12)_55%,transparent)]" />
              <div className="absolute left-1/2 top-[8%] h-[120px] w-[300px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,hsl(var(--aurora-3)/0.32),transparent)]" />
            </motion.div>

            {/* the road plane: bottom edge at the lens, running away */}
            <motion.div
              className="absolute bottom-0 left-1/2 -ml-[250px] w-[500px] origin-bottom [transform-style:preserve-3d]"
              style={{ height: length, transform, "--t": t } as never}
            >
              <div aria-hidden className="story-road absolute inset-x-0 -bottom-[420px] top-0" />
              {/* the part already travelled is lit */}
              <div aria-hidden className="story-road-lit absolute inset-x-0 -bottom-[420px]" style={{ height: lit + 420 }} />

              {stops.map((s, k) => (
                <RoadMarker key={s.key} stop={s} k={k} side={k % 2 === 0 ? "right" : "left"} />
              ))}
            </motion.div>

            {/* fog: the far end dissolves into the dark; the near edge vignettes */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,hsl(228_22%_3%)_0%,hsl(228_22%_3%/0.7)_12%,transparent_34%,transparent_88%,hsl(228_22%_3%/0.6)_100%)]"
            />
            <p className="label-mono pointer-events-none absolute bottom-3 left-4 text-muted-foreground">
              Scroll to travel
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function RoadMarker({ stop, k, side }: { stop: Stop; k: number; side: "left" | "right" }) {
  const done = stop.state === "done";
  const here = stop.state === "current";
  return (
    <div
      className="story-marker absolute left-1/2 [transform-style:preserve-3d]"
      style={{ bottom: (k + 1.25) * STEP, ["--k" as string]: k } as CSSProperties}
    >
      {/* ground ring, lying on the road */}
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-0 h-36 w-36 -translate-x-1/2 -translate-y-1/2 rounded-full border-2",
          here
            ? "border-primary bg-primary/15 shadow-[0_0_40px_hsl(var(--primary)/0.7)]"
            : done
              ? "border-primary/60 bg-primary/[0.06]"
              : "border-white/15",
        )}
      />
      {/* everything that stands up, facing the camera */}
      <div className="story-upright absolute left-0 top-0">
        {here && <span aria-hidden className="story-pillar" />}
        <Link
          href={stop.href}
          className={cn(
            "focus-ring group absolute bottom-0 flex w-[330px] items-center gap-4 rounded-xl",
            side === "right" ? "left-[-34px]" : "right-[-34px] flex-row-reverse text-right",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "grid h-[68px] w-[68px] shrink-0 place-items-center rounded-full border-[3px] transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none",
              here
                ? "border-primary bg-primary text-primary-foreground shadow-[0_0_28px_hsl(var(--primary)/0.85)]"
                : done
                  ? "border-primary/70 bg-[hsl(228_22%_5%)] text-primary"
                  : "border-white/20 bg-[hsl(228_22%_5%)] text-muted-foreground",
            )}
          >
            {here ? (
              <Play className="h-6 w-6 translate-x-px" fill="currentColor" />
            ) : done ? (
              <Check className="h-6 w-6" strokeWidth={3} />
            ) : (
              <span className="h-2 w-2 rounded-full bg-current" />
            )}
          </span>
          <span className="min-w-0">
            <span
              className={cn(
                "block font-mono text-[13px] uppercase tracking-[0.1em]",
                here ? "text-primary" : "text-muted-foreground",
              )}
            >
              {stop.note}
            </span>
            <span
              className={cn(
                "mt-1 line-clamp-2 block text-[21px] font-semibold leading-[1.12] group-hover:underline",
                stop.state === "ahead" ? "text-foreground/75" : "text-foreground",
              )}
            >
              {stop.title}
            </span>
          </span>
        </Link>
      </div>
    </div>
  );
}

/* ── Flat trail (phones, short windows, reduced motion) ─────────────── */

function Trail({ stops, copy }: { stops: Stop[]; copy: React.ReactNode }) {
  const reduce = useReducedMotionSafe();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
      {copy}
      <ol className="relative">
        {/* the rail */}
        <span aria-hidden className="absolute bottom-6 left-[21px] top-6 w-px bg-white/10" />
        {stops.map((s, k) => {
          const done = s.state === "done";
          const here = s.state === "current";
          return (
            <motion.li
              key={s.key}
              initial={reduce ? false : { opacity: 0, x: -14 }}
              whileInView={reduce ? undefined : { opacity: 1, x: 0 }}
              viewport={{ once: true, margin: "0px 0px -6% 0px" }}
              transition={{ duration: 0.5, ease: EASE, delay: Math.min(k, 6) * 0.05 }}
            >
              <Link
                href={s.href}
                className={cn(
                  "focus-ring group relative flex min-h-[64px] items-center gap-4 rounded-xl py-2 pr-3",
                  here && "bg-primary/[0.06]",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "relative grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 bg-background",
                    here
                      ? "border-primary bg-primary text-primary-foreground shadow-[0_0_20px_hsl(var(--primary)/0.7)]"
                      : done
                        ? "border-primary/70 text-primary"
                        : "border-white/15 text-muted-foreground",
                  )}
                >
                  {here ? (
                    <Play className="h-4 w-4 translate-x-px" fill="currentColor" />
                  ) : done ? (
                    <Check className="h-4 w-4" strokeWidth={3} />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={cn("block font-mono text-[10px] uppercase tracking-[0.12em]", here ? "text-primary" : "text-muted-foreground")}>
                    {s.note}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block text-[15px] font-semibold leading-snug group-hover:underline",
                      s.state === "ahead" ? "text-foreground/75" : "text-foreground",
                    )}
                  >
                    {s.title}
                  </span>
                </span>
              </Link>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
