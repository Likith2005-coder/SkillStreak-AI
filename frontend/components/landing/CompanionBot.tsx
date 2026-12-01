"use client";

/**
 * SignalBot as the landing page's companion: pinned to the bottom-right
 * corner, it rides along while the visitor scrolls and narrates the page.
 *
 *   appear   a spring drop-in once the boot intro lifts (introBus), after the
 *            hero has had its opening
 *   follow   fixed in the corner, with a little physical response to scrolling:
 *            scroll velocity → a lagging lift + lean (useVelocity → useSpring →
 *            transform). SignalBotLive already turns its eyes toward the scroll
 *            direction, so this only adds the body's inertia.
 *   narrate  each `[data-narrate]` section says its line once per visit as it
 *            crosses the middle of the screen. Lines are spaced at least
 *            NARRATE_GAP apart; a line that has to wait is dropped if its
 *            section has scrolled away by then.
 *   make way when a `[data-bot-avoid]` element (a CTA row) passes under it
 *            in the bottom corner, it tucks half off the edge so it never covers
 *            a button, and peeks back out after.
 *   play     it is a `roam` bot: drag it anywhere, throw it and it bounces off
 *            the screen edges before springing back to this corner.
 *
 * Reduced motion: no drop-in, sway or tuck animation; it is simply there and
 * can still talk.
 */

import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useSpring, useTransform, useVelocity } from "framer-motion";
import { SignalBotLive } from "@/components/3d/SignalBotLive";
import { useNarration } from "@/components/mascot/useNarration";
import { useTucked } from "@/components/mascot/useTucked";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { useIntroDone } from "./introBus";

/** Wait for the hero's opening (and the bot's own greeting) before narrating. */
const APPEAR_DELAY = 1.5;
const FIRST_LINE_AFTER = (APPEAR_DELAY + 3.2) * 1000;

export function CompanionBot() {
  const reduce = useReducedMotionSafe();
  const introDone = useIntroDone();
  const box = useRef<HTMLDivElement>(null);
  const tucked = useTucked(introDone, box, "right");
  useNarration(introDone, FIRST_LINE_AFTER);

  // Scroll inertia: velocity (px/s) → a smoothed, clamped lift and lean.
  // Scrolling down, the page pulls the bot along and it lags a touch behind.
  const { scrollY } = useScroll();
  const velocity = useVelocity(scrollY);
  const smooth = useSpring(velocity, { stiffness: 220, damping: 32, mass: 0.6 });
  const y = useTransform(smooth, [-2600, 0, 2600], [12, 0, -12], { clamp: true });
  const rotate = useTransform(smooth, [-2600, 0, 2600], [-7, 0, 7], { clamp: true });
  // Touch screens skip the scroll lean: a spring re-rendering the dock on
  // every frame of a swipe was part of the phone scroll stutter.
  const [coarse, setCoarse] = useState(false);
  useEffect(() => setCoarse(window.matchMedia?.("(pointer: coarse)").matches ?? false), []);

  if (!introDone) return null;

  const bot = (
    <SignalBotLive className="h-full w-full" label="SignalBot, your AI tutor. Click me!" roam />
  );

  return (
    <div ref={box} className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom,0px)_+_1.25rem)] right-[max(1.25rem,env(safe-area-inset-right))] z-40 h-[72px] w-[72px] sm:bottom-[calc(env(safe-area-inset-bottom,0px)_+_2rem)] sm:right-[max(2rem,env(safe-area-inset-right))] sm:h-24 sm:w-24">
      {reduce ? (
        <div
          className="pointer-events-auto h-full w-full"
          style={{ transform: tucked ? "translateX(62%)" : undefined }}
        >
          {bot}
        </div>
      ) : (
        <motion.div
          className="pointer-events-auto h-full w-full"
          initial={{ opacity: 0, y: -140, scale: 0.5, rotate: -12 }}
          animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 15, mass: 0.9, delay: APPEAR_DELAY }}
        >
          {/* make way for a CTA: tuck half off the edge, peek back after */}
          <motion.div
            className="h-full w-full"
            animate={tucked ? { x: "62%", rotate: -14 } : { x: "0%", rotate: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
          >
            <motion.div className="h-full w-full" style={coarse ? undefined : { y, rotate, transformOrigin: "50% 85%" }}>
              <div className="anim-bob-6 h-full w-full">{bot}</div>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}
