"use client";

/**
 * The dashboard: one working screen, then a story you scroll through.
 *
 * The opening screen is the app (nothing here waits on an animation):
 *   1. a compact welcome (the mascot's bubble carries rotating tips)
 *   2. the focus row: Continue (dominant) beside Today (goal, week, streak)
 *   3. the pulse row: Mistake review · Level · League, quiet and equal
 *
 * Below it, seven chapters (components/dashboard/story):
 *   01 The streak   twelve weeks as a 3D field of ember columns
 *   02 The path     the roadmap as a road the camera travels (pinned)
 *   03 The domains  nine domains in orbit round the mark
 *   04 Interviews   interview prep for the active domain, dealt as a deck
 *   05 The record   recent quizzes and weak areas
 *   06 Trophies     the badge coverflow
 *   07 Next         the closing shot: the one thing to do next
 * then the reading list and the Arsenal door. On `cine` screens each chapter
 * is on a scroll-linked camera; phones get the same chapters flat with one-off reveals. SignalBot docks
 * in the corner past the opening screen and narrates each chapter.
 *
 * Entrance (see components/dashboard/cinema.tsx):
 *   - first visit in a browser session: a ~2s opening shot. The page fades up
 *     from black under one aurora light sweep, the kicker types in, the
 *     headline rises word by word out of a blur and the name glows on last,
 *     the mascot drops in on a spring, the Continue panel ignites (beam +
 *     light bloom), Today's ring draws with a comet riding it, then the pulse
 *     cards and the explore area cascade in. Any click, key, wheel, touch or
 *     scroll completes it instantly; everything is clickable throughout.
 *   - every later visit: one staggered rise (0.06s apart, 0.4s each), so the
 *     most-visited screen settles in about half a second.
 *   - reduced motion: everything is in place from the first frame; no sweep,
 *     drift, parallax or cursor light.
 * Atmosphere: drifting aurora pools, film grain and a cursor light behind the
 * header, on a layer that lags the content on scroll.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, type Variants } from "framer-motion";
import { BarChart3 } from "lucide-react";
import { fireGoalConfetti } from "@/components/playground/DailyGoal";
import { botReact } from "@/components/mascot/bus";
import { MascotTips } from "@/components/dashboard/MascotTips";
import { ContinueHero } from "@/components/dashboard/ContinueHero";
import { TodayPanel } from "@/components/dashboard/TodayPanel";
import { LeaguePulse, LevelPulse, ReviewPulse } from "@/components/dashboard/PulseCards";
import { Chapter, ChapterRail, type ChapterMeta } from "@/components/dashboard/story/stage";
import { StreakField } from "@/components/dashboard/story/StreakField";
import { PathRoad } from "@/components/dashboard/story/PathRoad";
import { DomainOrbit } from "@/components/dashboard/story/DomainOrbit";
import { InterviewDeck } from "@/components/dashboard/story/InterviewDeck";
import { NextShot } from "@/components/dashboard/story/NextShot";
import { StoryCompanion } from "@/components/dashboard/story/StoryCompanion";
import { RecentAttempts } from "@/components/dashboard/RecentAttempts";
import { ArsenalStrip } from "@/components/dashboard/ArsenalStrip";
import {
  CinemaBackdrop,
  Curtain,
  EASE,
  Reveal,
  SHOT,
  shot,
  useOpeningShot,
} from "@/components/dashboard/cinema";
import { useUserStore } from "@/store/userStore";
import { cn } from "@/lib/utils";
import {
  apiErrorMessage,
  fetchBadges,
  fetchOverview,
  fetchReview,
  fetchStreak,
  fetchToday,
  type Badge,
  type ProgressOverview,
  type ReviewList,
  type Streak,
  type TodayProgress,
} from "@/lib/api";
import { levelForXp } from "@/lib/level";
import { WeakAreasCard } from "@/components/progress/WeakAreasCard";
import { BadgeCoverflow } from "@/components/gamification/BadgeCoverflow";
import { RecommendedNext } from "@/components/resources/RecommendedNext";

const page: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};
const rise: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

const CHAPTERS: ChapterMeta[] = [
  { id: "today", label: "Today" },
  { id: "streak", label: "The streak" },
  { id: "path", label: "The path" },
  { id: "domains", label: "The domains" },
  { id: "interview", label: "Interviews" },
  { id: "record", label: "The record" },
  { id: "trophies", label: "Trophies" },
  { id: "next", label: "Next" },
];
const TOTAL = CHAPTERS.length - 1;

/**
 * SignalBot notices what changed since the learner's last visit on this
 * device: a new level, a longer streak, or XP earned in between (which it
 * eats). Compared against a small per-user record in localStorage; the first
 * visit only writes it.
 */
function useSinceLastVisit(userId: string | undefined, xp: number | undefined, days: number | null, hold: boolean) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || hold || !userId || xp === undefined || days === null) return;
    done.current = true;
    const key = `skillstreak.seen.${userId}`;
    const level = levelForXp(xp).level;
    let prev: { xp: number; days: number; level: number } | null = null;
    try {
      prev = JSON.parse(window.localStorage.getItem(key) ?? "null");
      window.localStorage.setItem(key, JSON.stringify({ xp, days, level }));
    } catch {
      return; // storage blocked: nothing to compare against
    }
    if (!prev || typeof prev.xp !== "number") return;
    const gained = xp - prev.xp;
    const reaction =
      level > prev.level
        ? ({ mood: "levelup", say: `Level ${level}. You earned it.` } as const)
        : days > prev.days && days > 1
          ? ({ mood: "streak", say: `Day ${days}. Still burning.` } as const)
          : gained > 0
            ? ({ mood: "feed", say: `+${gained} XP since last time. Yum.` } as const)
            : null;
    if (!reaction) return;
    // After the greeting has had its turn. Not cleared on re-render: the
    // record is already written, so the reaction must still play.
    window.setTimeout(() => botReact({ ...reaction, durationMs: 2600 }), 4600);
  }, [userId, xp, days, hold]);
}

export default function DashboardPage() {
  const user = useUserStore((s) => s.user);
  const [overview, setOverview] = useState<ProgressOverview | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [badges, setBadges] = useState<Badge[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchOverview(), fetchStreak(), fetchBadges()])
      .then(([o, s, b]) => {
        if (cancelled) return;
        setOverview(o);
        setStreak(s);
        setBadges(b);
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, "Could not load your progress")));
    return () => {
      cancelled = true;
    };
  }, []);

  // Today's goal + mistake count load on their own so a slow one never holds
  // up the hero. Failures just leave the panels in their quiet state.
  const [today, setToday] = useState<TodayProgress | null>(null);
  const [review, setReview] = useState<ReviewList | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchToday()
      .then((t) => !cancelled && setToday(t))
      .catch(() => undefined);
    fetchReview()
      .then((r) => !cancelled && setReview(r))
      .catch(() => !cancelled && setReview({ items: [], total: 0 }));
    return () => {
      cancelled = true;
    };
  }, []);

  const { mode, playing, started, waiting, reduce } = useOpeningShot(overview !== null || error !== null);
  const quick = mode === "quick";
  const heroRef = useRef<HTMLDivElement>(null);
  useSinceLastVisit(user?.id, user?.xp, streak ? streak.currentStreak : null, playing);

  // Header text drifts a little slower than the page on scroll (depth).
  const { scrollY } = useScroll();
  const headY = useTransform(scrollY, [0, 600], [0, 18], { clamp: true });

  // During the opening, Today's numbers wait for their panel to arrive so the
  // ring draws (with its comet) on screen rather than before the reveal.
  const [todayGate, setTodayGate] = useState(!playing);
  useEffect(() => {
    if (!playing) {
      setTodayGate(true);
      return;
    }
    if (!started) return;
    const t = window.setTimeout(() => setTodayGate(true), SHOT.todayData);
    return () => window.clearTimeout(t);
  }, [playing, started]);

  // Celebrate the daily goal once per browser session per (UTC) day: confetti
  // plus the mascot cheering. After an opening shot, right as it lands.
  useEffect(() => {
    if (playing) return;
    if (!today || today.goalXp <= 0 || today.xpToday < today.goalXp) return;
    const KEY = "skillstreak.goalCelebrated";
    try {
      if (window.sessionStorage.getItem(KEY) === today.date) return;
      window.sessionStorage.setItem(KEY, today.date);
    } catch {
      // storage blocked: still celebrate, just maybe more than once
    }
    const t = window.setTimeout(
      () => {
        fireGoalConfetti();
        botReact({ mood: "celebrate", say: "Goal smashed!" });
      },
      mode === "opening" ? 150 : 700,
    );
    return () => window.clearTimeout(t);
  }, [today, playing, mode]);

  if (!user) return null;

  const totals = overview?.totals;
  const activeDomains = overview?.perDomain.filter((d) => d.done > 0).length ?? 0;
  const firstName = user.name.split(" ")[0];
  const days = streak?.currentStreak ?? 0;
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const domainSlug = overview?.recommended?.domain.slug;
  const domainName = overview?.recommended?.domain.name;

  const earned = badges?.filter((b) => b.earnedAt).length ?? 0;
  const weak = overview?.weakAreas.length ?? 0;
  const domainCount = overview?.perDomain.length ?? 9;
  // Interview prep opens for the domain being studied; failing that, the
  // first one with any progress.
  const begun = overview?.perDomain.find((d) => d.done > 0);
  const prepDomain = overview?.recommended
    ? { slug: overview.recommended.domain.slug, name: overview.recommended.domain.name }
    : begun
      ? { slug: begun.slug, name: begun.name }
      : null;

  // What SignalBot says as each chapter crosses the middle of the screen.
  const lines = overview
    ? {
        streak: days > 0 ? `Day ${days}. Keep it lit.` : "One topic lights the first day.",
        path: overview.recommended ? "This is your road so far." : "Every road starts with one pick.",
        domains: activeDomains > 0 ? `${activeDomains} of ${domainCount} in motion.` : "Nine worlds. Pick one.",
        interview: "Interviews. Want to rehearse?",
        record: weak > 0 ? "Weak spots are just next steps." : "A clean record so far.",
        trophies: badges ? `${earned} of ${badges.length} trophies.` : undefined,
        next: "One more topic. I am ready.",
      }
    : null;

  // Quick mode: the classic staggered rise. Opening / still: framer stays
  // out of the way (the opening's keyframes are CSS classes, see `shot`).
  const v = quick ? rise : undefined;
  const words = ["Welcome", "back,"];
  const nameAt = SHOT.words + words.length * SHOT.wordStagger + 60;
  const kicker = shot(playing, "cine-type", SHOT.kicker);
  const lead = shot(playing, "cine-fade", SHOT.lead);
  const name = shot(playing, "cine-name", nameAt);
  const pulse = shot(playing, "", SHOT.pulse);

  return (
    <div className={cn("relative isolate overflow-x-clip", waiting && "cine-wait")}>
      <CinemaBackdrop playing={playing} reduce={reduce} />
      {/* Film grain: static, fixed, on its own layer (cheap while scrolling). */}
      <div className="noise-overlay" aria-hidden />
      {playing && <Curtain held={waiting} />}
      <ChapterRail chapters={CHAPTERS} />
      <StoryCompanion hero={heroRef} narrationKey={`${!!lines}-${!!badges}`} />

      <motion.main
        variants={page}
        initial={quick ? "hidden" : false}
        animate="show"
        className="container max-w-[1280px] px-4 pb-16 pt-8 lg:pt-10"
      >
        {/* ── Opening screen: the app. On its own layer (z-20) so a thrown
            mascot flies over the chapters below. It is deliberately not on a
            scroll camera: transforming this whole block (animated border
            beam, blurred light pools) cost 50ms a frame when measured. ── */}
        <div ref={heroRef} data-chapter="today" data-chapter-label="Today" className="relative z-20">
          {/* ── 1. Welcome ──────────────────────────────────────── */}
          <motion.header variants={v} className="relative z-10">
            {/* md+: reserve the mascot block's height (~142px) so the headline
                doesn't drop when the mascot mounts with the data. */}
            <motion.div
              style={reduce ? undefined : { y: headY }}
              className="flex items-end justify-between gap-8 md:min-h-[142px]"
            >
              <div className="min-w-0">
                <p className="label-mono flex items-center gap-2 text-muted-foreground">
                  <span aria-hidden className="relative flex h-2 w-2">
                    {!reduce && <span className="absolute inset-0 animate-ping rounded-full bg-primary opacity-60" />}
                    <span className="relative h-2 w-2 rounded-full bg-primary shadow-[0_0_8px_hsl(var(--primary))]" />
                  </span>
                  <span className={kicker.className} style={kicker.style}>
                    {todayLabel}
                    {days > 0 && <span className="text-energy"> · Day {days}</span>}
                  </span>
                </p>
                <h1 className="mt-3 font-display text-[clamp(2.4rem,6vw,4.25rem)] leading-[0.95] text-foreground [text-wrap:balance]">
                  {words.map((w, i) => {
                    const p = shot(playing, "cine-word", SHOT.words + i * SHOT.wordStagger);
                    return (
                      <span key={w}>
                        <span className={cn("inline-block", p.className)} style={p.style}>
                          {w}
                        </span>{" "}
                      </span>
                    );
                  })}
                  <span className={cn("inline-block", name.className)} style={name.style}>
                    <span className="font-serif-accent text-primary text-glow">{firstName}</span>
                    <span className="text-primary">.</span>
                  </span>
                </h1>
                <p
                  className={cn(
                    "mt-3 max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base",
                    lead.className,
                  )}
                  style={lead.style}
                >
                  {overview
                    ? totals && totals.topicsCompleted > 0
                      ? `${totals.topicsCompleted} of ${totals.topicsAvailable} topics cleared across ${activeDomains} domain${activeDomains === 1 ? "" : "s"}. Your next unit is lined up.`
                      : "Your path is lined up. One topic today starts the streak."
                    : "Loading your path…"}
                </p>
              </div>
              {overview && (
                // The mascot drops in from above on a spring during the opening;
                // a skip snaps it home.
                <motion.div
                  className="hidden shrink-0 md:block"
                  initial={playing ? { y: -90, opacity: 0, rotate: -8 } : false}
                  animate={
                    waiting
                      ? { y: -90, opacity: 0, rotate: -8 }
                      : playing
                      ? {
                          y: 0,
                          opacity: 1,
                          rotate: 0,
                          transition: {
                            type: "spring",
                            stiffness: 260,
                            damping: 17,
                            mass: 0.9,
                            delay: SHOT.mascot / 1000,
                            opacity: { duration: 0.3, delay: SHOT.mascot / 1000 },
                          },
                        }
                      : { y: 0, opacity: 1, rotate: 0, transition: { duration: 0 } }
                  }
                >
                  <MascotTips
                    key={domainSlug ?? "generic"}
                    domainSlug={domainSlug}
                    domainName={domainName}
                    size={96}
                    className="flex"
                    roam
                  />
                </motion.div>
              )}
            </motion.div>
          </motion.header>

          {error && (
            <div className="mt-6 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive-text">
              {error}
            </div>
          )}

          {/* ── 2. Focus row: Continue + Today ──────────────────── */}
          <motion.div
            variants={v}
            className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]"
          >
            <ContinueHero overview={overview} ignite={playing} delayMs={SHOT.hero} igniteMs={SHOT.ignite} />
            <TodayPanel
              today={todayGate ? today : null}
              streak={todayGate ? streak : null}
              {...shot(playing, "cine-rise", SHOT.today)}
            />
          </motion.div>

          {/* ── 3. Pulse row ────────────────────────────────────── */}
          <motion.div variants={v} className="mt-6">
            <Reveal>
              <div
                className={cn("grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-3 sm:gap-6", playing && "cine-cascade")}
                style={pulse.style}
              >
                <ReviewPulse review={review} />
                <LevelPulse xp={user.xp} />
                <LeaguePulse />
              </div>
            </Reveal>
          </motion.div>
        </div>

        {/* Phones: the tips live here, under the stats (the header has no room). */}
        {overview && (
          <motion.div variants={v} className="mt-6 md:hidden">
            <div {...shot(playing, "cine-rise", SHOT.phoneMascot)}>
              <MascotTips
                key={domainSlug ?? "generic"}
                domainSlug={domainSlug}
                domainName={domainName}
                size={64}
                className="w-full"
                bubbleClassName="mb-3 min-w-0 flex-1 max-w-none"
              />
            </div>
          </motion.div>
        )}

        {/* ── The story ───────────────────────────────────────── */}
        <Chapter
          id="streak"
          index={1}
          total={TOTAL}
          label="The streak"
          title="Twelve weeks of showing up"
          lead="Every day you finished a lesson or a quiz, standing where you left it."
          narrate={lines?.streak}
          narrateMood={days > 0 ? "streak" : undefined}
          // The field stages itself (it rises and turns as it scrolls in); a
          // second camera around a hundred 3D faces doubled its frame cost.
          camera="none"
        >
          <StreakField streak={streak} />
        </Chapter>

        <Chapter
          id="path"
          index={2}
          total={TOTAL}
          label="The path"
          title="The road you are on"
          lead={
            overview?.recommended
              ? "The topics behind you, the one you are on, and what is waiting past it."
              : "You have not picked a road yet. Here is how the first one goes."
          }
          narrate={lines?.path}
          camera="none"
        >
          <PathRoad overview={overview} />
        </Chapter>

        <Chapter
          id="domains"
          index={3}
          total={TOTAL}
          label="The domains"
          title="Nine domains, one orbit"
          lead={
            overview
              ? activeDomains > 0
                ? `You are moving in ${activeDomains} of ${domainCount}. Each rim fills as you clear its topics.`
                : `${totals?.topicsAvailable ?? 582} topics across ${domainCount} domains. None started yet, so any of them is a good first.`
              : undefined
          }
          narrate={lines?.domains}
          action={
            <Link
              href="/progress"
              className="focus-ring inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-secondary hover:underline"
            >
              <BarChart3 className="h-4 w-4" aria-hidden />
              All stats
            </Link>
          }
        >
          <DomainOrbit tiles={overview?.perDomain ?? null} />
        </Chapter>

        <Chapter
          id="interview"
          index={4}
          total={TOTAL}
          label="Interviews"
          title="Get interview-ready"
          lead="The part most learners never find: a full interview kit for the domain you are studying."
          narrate={lines?.interview}
          narrateMood="curious"
        >
          <InterviewDeck domain={prepDomain} />
        </Chapter>

        <Chapter
          id="record"
          index={5}
          total={TOTAL}
          label="The record"
          title="What the quizzes say"
          lead="Your latest scores, and the topics worth a second pass."
          narrate={lines?.record}
        >
          {overview ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <RecentAttempts items={overview.recentAttempts} />
              <WeakAreasCard items={overview.weakAreas} attempts={overview.totals.attempts} />
            </div>
          ) : (
            <SkeletonGrid />
          )}
        </Chapter>

        <Chapter
          id="trophies"
          index={6}
          total={TOTAL}
          label="Trophies"
          title="Proof you were here"
          lead={
            badges
              ? earned > 0
                ? "Each one marks something you actually did. The locked ones say what they are waiting for."
                : "None earned yet. The first usually comes with your first passed quiz."
              : undefined
          }
          narrate={lines?.trophies}
          narrateMood="happy"
          camera="once"
        >
          {badges ? <BadgeCoverflow badges={badges} /> : <SkeletonGrid />}
        </Chapter>

        <Chapter
          id="next"
          index={7}
          total={TOTAL}
          label="Next"
          title="Now, the next"
          accent="one."
          narrate={lines?.next}
          narrateMood="happy"
          camera="once"
        >
          <NextShot overview={overview} streak={streak} today={today} xp={user.xp} />
        </Chapter>

        {/* ── After the story: the reading list and the Arsenal door ── */}
        <section aria-labelledby="upnext-h" className="mt-16 lg:mt-24">
          <h2 id="upnext-h" className="mb-5 font-display text-[1.6rem] leading-none text-foreground sm:text-[1.9rem]">
            Worth reading next
          </h2>
          <Reveal>
            <RecommendedNext showHeading={false} />
          </Reveal>
        </section>

        <div className="mt-10">
          <Reveal>
            <ArsenalStrip />
          </Reveal>
        </div>
      </motion.main>
    </div>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="card-chunky h-[136px] animate-pulse motion-reduce:animate-none" />
      ))}
    </div>
  );
}
