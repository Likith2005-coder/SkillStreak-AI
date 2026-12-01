"use client";

/**
 * Chapter "Interview prep": the door to `/domains/<slug>/interview` for the
 * domain the learner is working in. It is open from day one and its level
 * follows their progress, so this chapter always has somewhere to send them.
 *
 * Cine screens: the four parts of the prep page are cards that start as one
 * tilted deck and deal themselves out into a 2x2 grid as the chapter scrolls
 * in. One scroll-linked motion value drives four transforms (one per card);
 * at rest the cards are simply in their grid cells with no transform. Phones and reduced motion: the grid,
 * flat.
 *
 * The button is in the left column from the first frame; nothing waits for
 * the deal.
 */

import { useRef } from "react";
import Link from "next/link";
import { motion, useTransform, type MotionValue } from "framer-motion";
import { ArrowRight, CalendarDays, Layers, ListChecks, Play, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCine, useScrollRange } from "./stage";

type Part = { icon: LucideIcon; title: string; body: string; tone: string };

const PARTS: Part[] = [
  {
    icon: ListChecks,
    title: "The questions",
    body: "Concept, system design, behavioural, code and trap questions, each with a model answer and why it gets asked.",
    tone: "text-secondary",
  },
  {
    icon: Play,
    title: "Practice mode",
    body: "One shuffled question at a time. Answer out loud, reveal, then mark it Got it or Need work.",
    tone: "text-primary",
  },
  {
    icon: Layers,
    title: "System design",
    body: "Real scenarios with a solution outline and the follow-ups an interviewer pushes on.",
    tone: "text-grape",
  },
  {
    icon: CalendarDays,
    title: "A 7-day plan",
    body: "One focus and one thing to produce for each day of the week before the interview.",
    tone: "text-xp",
  },
];

/** Where each card sits in the deck before it is dealt (offsets back toward the grid's centre). */
const DECK = [
  { dx: 52, dy: 54, rz: -7, dz: 60 },
  { dx: -52, dy: 54, rz: 5, dz: 20 },
  { dx: 52, dy: -54, rz: 8, dz: -20 },
  { dx: -52, dy: -54, rz: -4, dz: -60 },
];

export function InterviewDeck({ domain }: { domain: { slug: string; name: string } | null }) {
  const cine = useCine();
  const href = domain ? `/domains/${domain.slug}/interview` : "/domains";

  const copy = (
    <div className="min-w-0">
      <p className="text-sm font-medium text-primary">{domain ? domain.name : "Pick a domain first"}</p>
      <p className="mt-2 font-display text-[clamp(1.6rem,2.6vw,2.25rem)] leading-[1.08] text-foreground [text-wrap:balance]">
        {domain
          ? "What you have learned, asked the way an interviewer asks it."
          : "Every domain has its own interview prep."}
      </p>
      <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-muted-foreground">
        {domain
          ? "It is open now, not after the last topic. The level follows how far you are in the roadmap, so it stays worth coming back to."
          : "Choose one of the 9 domains and its prep opens with it: questions, practice mode, system design and a 7-day plan."}
      </p>
      <div className="mt-7" data-bot-avoid="">
        <Button asChild size="lg">
          <Link href={href}>
            {domain ? "Open interview prep" : "Browse domains"}{" "}
            <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.5} />
          </Link>
        </Button>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
      {copy}
      {cine ? <Deck3D /> : <Cards />}
    </div>
  );
}

function CardBody({ part }: { part: Part }) {
  return (
    <>
      <part.icon className={`h-5 w-5 ${part.tone}`} aria-hidden />
      <p className="mt-4 font-display text-lg leading-tight text-foreground">{part.title}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{part.body}</p>
    </>
  );
}

function Cards() {
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
      {PARTS.map((p) => (
        <li key={p.title} className="card-chunky p-5">
          <CardBody part={p} />
        </li>
      ))}
    </ul>
  );
}

function Deck3D() {
  const ref = useRef<HTMLUListElement>(null);
  const p = useScrollRange(ref, ["start", 0.95], ["start", 0.4]);
  // 1 = still a deck, 0 = dealt.
  const held = useTransform(p, [0, 1], [1, 0]);
  return (
    <ul ref={ref} className="grid grid-cols-2 gap-5 [perspective:1400px] [transform-style:preserve-3d]">
      {PARTS.map((part, i) => (
        <DealtCard key={part.title} part={part} held={held} at={DECK[i]} />
      ))}
    </ul>
  );
}

function DealtCard({ part, held, at }: { part: Part; held: MotionValue<number>; at: (typeof DECK)[number] }) {
  const transform = useTransform(held, (f) =>
    f <= 0.001
      ? "none"
      : `translate3d(${(f * at.dx).toFixed(2)}%, ${(f * at.dy).toFixed(2)}%, ${(f * at.dz).toFixed(1)}px) rotateX(${(f * 42).toFixed(2)}deg) rotateZ(${(f * at.rz).toFixed(2)}deg)`,
  );
  return (
    <motion.li className="card-chunky p-5" style={{ transform }}>
      <CardBody part={part} />
    </motion.li>
  );
}
