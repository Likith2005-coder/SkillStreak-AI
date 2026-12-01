"use client";

/**
 * The closing shot: the one thing to do next, alone on the screen, with what
 * it is worth in the three currencies the app runs on (XP, level, streak).
 * The title pushes in a little as it arrives (once); light rises behind it.
 */

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Flame, Gem, Star } from "lucide-react";
import type { ProgressOverview, Streak, TodayProgress } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { levelForXp } from "@/lib/level";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { EASE } from "./stage";

export function NextShot({
  overview,
  streak,
  today,
  xp,
}: {
  overview: ProgressOverview | null;
  streak: Streak | null;
  today: TodayProgress | null;
  xp: number;
}) {
  const reduce = useReducedMotionSafe();
  const rec = overview?.recommended ?? null;
  const { level, into, span } = levelForXp(xp);
  const toGo = Math.max(0, span - into);
  const days = streak?.currentStreak ?? 0;
  const countedToday = !!today && (today.topicsToday > 0 || today.quizzesToday > 0);

  const worth = [
    { icon: Gem, tone: "text-xp", text: "Up to 35 XP for the lesson and its quiz" },
    { icon: Star, tone: "text-grape", text: `${toGo.toLocaleString()} XP from Level ${level + 1}` },
    {
      icon: Flame,
      tone: "text-energy",
      text: countedToday
        ? "Today already counts toward your streak"
        : days > 0
          ? `Takes your streak to day ${days + 1}`
          : "Starts your streak at day 1",
    },
  ];

  return (
    <div className="relative isolate overflow-hidden rounded-[1.4rem] border border-white/[0.07] bg-[hsl(228_20%_4.5%)] px-5 py-14 text-center sm:px-10 lg:py-24">
      {/* light rising from the floor */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <motion.div
          className="absolute bottom-[-55%] left-1/2 h-[120%] w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,hsl(var(--aurora-4)/0.20),hsl(var(--aurora-3)/0.07)_55%,transparent)]"
          initial={reduce ? false : { opacity: 0, y: 80 }}
          whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px -15% 0px" }}
          transition={{ duration: 1.4, ease: EASE }}
        />
        <div className="grid-faint absolute inset-0 opacity-70" />
      </div>

      {overview ? (
        <motion.div
          initial={reduce ? false : { opacity: 0.4, scale: 0.9 }}
          whileInView={reduce ? undefined : { opacity: 1, scale: 1 }}
          viewport={{ once: true, margin: "0px 0px -15% 0px" }}
          transition={{ duration: 1, ease: EASE }}
        >
          <p className="text-sm font-medium text-primary">
            {rec ? `Next up in ${rec.domain.name}` : "Your first step"}
          </p>
          <p className="mx-auto mt-4 max-w-[18ch] font-display text-[clamp(2.1rem,6.2vw,4.75rem)] leading-[0.98] text-foreground [text-wrap:balance]">
            {rec ? rec.topicTitle : "Pick a domain."}
          </p>

          <ul className="mx-auto mt-8 flex max-w-3xl flex-col items-center justify-center gap-x-8 gap-y-2.5 text-sm text-muted-foreground md:flex-row">
            {worth.map((w) => (
              <li key={w.text} className="flex items-center gap-2">
                <w.icon className={`h-4 w-4 shrink-0 ${w.tone}`} aria-hidden />
                <span>{w.text}</span>
              </li>
            ))}
          </ul>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3" data-bot-avoid="">
            <Button asChild size="lg" className="h-[3.25rem] px-8 text-base">
              <Link href={rec ? `/topic/${rec.topicId}` : "/domains"}>
                {rec ? "Continue" : "Browse domains"} <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.5} />
              </Link>
            </Button>
            {rec && (
              <Button asChild variant="outline" size="lg">
                <Link href="/chatbot">Ask the tutor first</Link>
              </Button>
            )}
          </div>
        </motion.div>
      ) : (
        <div aria-hidden className="mx-auto max-w-xl space-y-4">
          <div className="mx-auto h-3 w-40 animate-pulse rounded bg-white/[0.06] motion-reduce:animate-none" />
          <div className="mx-auto h-14 w-4/5 animate-pulse rounded-lg bg-white/[0.06] motion-reduce:animate-none" />
          <div className="mx-auto h-[3.25rem] w-44 animate-pulse rounded-xl bg-white/[0.06] motion-reduce:animate-none" />
        </div>
      )}
    </div>
  );
}
