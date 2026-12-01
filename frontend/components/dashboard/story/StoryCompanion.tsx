"use client";

/**
 * SignalBot as the dashboard story's guide.
 *
 * While the opening screen is in view the welcome mascot is the bot. Once
 * the learner scrolls past it, this small docked one pops in (bottom-left on
 * desktop, clear of the chat launcher; bottom-right above the tab bar on
 * phones) and says each chapter's `data-narrate` line as the chapter crosses
 * the middle of the screen. It is a full `roam` bot: pet it, charge a jump,
 * poke the antenna, or throw it around the screen.
 *
 * Everything here is observer-driven (IntersectionObserver for the dock, the
 * narration and making way for buttons). Nothing runs or re-renders per
 * scroll frame, on any pointer type.
 */

import { useEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SignalBotLive } from "@/components/3d/SignalBotLive";
import { useNarration } from "@/components/mascot/useNarration";
import { useTucked } from "@/components/mascot/useTucked";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";

export function StoryCompanion({
  hero,
  narrationKey,
}: {
  /** The opening screen: the dock shows once this has left the viewport. */
  hero: RefObject<HTMLElement>;
  /** Changes when chapters gain their narration lines (data landed). */
  narrationKey: string;
}) {
  const reduce = useReducedMotionSafe();
  const box = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const [side, setSide] = useState<"left" | "right">("left");

  useEffect(() => {
    const el = hero.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), { rootMargin: "-80px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hero]);

  // Phones dock it on the right (above the tab bar); md and up on the left.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setSide(mq.matches ? "left" : "right");
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useNarration(true, 4200, narrationKey);
  const tucked = useTucked(away, box, side, 170);
  const tuckX = side === "left" ? "-62%" : "62%";

  return (
    <div
      ref={box}
      className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom,0px)_+_5.5rem)] right-3 z-40 h-14 w-14 md:bottom-5 md:left-4 md:right-auto md:h-[76px] md:w-[76px]"
    >
      <AnimatePresence>
        {away &&
          (reduce ? (
            <div
              key="dock"
              className="pointer-events-auto h-full w-full"
              style={{ transform: tucked ? `translateX(${tuckX})` : undefined }}
            >
              <SignalBotLive className="h-full w-full" label="SignalBot, your guide. Click me." roam />
            </div>
          ) : (
            <motion.div
              key="dock"
              className="pointer-events-auto h-full w-full"
              initial={{ opacity: 0, y: 60, scale: 0.4, rotate: side === "left" ? -18 : 18 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, y: 40, scale: 0.5, transition: { duration: 0.22 } }}
              transition={{ type: "spring", stiffness: 300, damping: 17, mass: 0.8 }}
            >
              {/* make way for a button row: tuck half off the edge, peek back after */}
              <motion.div
                className="h-full w-full"
                animate={tucked ? { x: tuckX, rotate: side === "left" ? 14 : -14 } : { x: "0%", rotate: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
              >
                <div className="anim-bob-6 h-full w-full">
                  <SignalBotLive className="h-full w-full" label="SignalBot, your guide. Click me." roam />
                </div>
              </motion.div>
            </motion.div>
          ))}
      </AnimatePresence>
    </div>
  );
}
