"use client";

/**
 * The page's last frame: a huge "SkillStreak" in dark metal, cut off by the
 * bottom of the page, with a band of light that travels across it as you
 * scroll the final stretch and comes to rest on it at the very bottom.
 *
 * Two copies of the word sit on top of each other: a dim one, and a bright
 * one seen only through a soft-edged window. The window slides right while
 * the bright copy slides left by the same amount, so the letters stay put and
 * only the light moves. Transform only (container-query units keep the two
 * in step at any width). Reduced motion: the light rests where the scroll would leave it.
 *
 * Decorative: the metal fill is the one neutral gradient on type in the
 * product, kept to this aria-hidden mark.
 */

import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";

const WORD =
  "block whitespace-nowrap text-center font-display text-[length:21cqw] leading-[0.8] bg-clip-text text-transparent";

export function FooterWordmark() {
  const reduce = useReducedMotionSafe();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const out = useTransform(scrollYProgress, (v) => `${-45 + v * 80}cqw`);
  const back = useTransform(scrollYProgress, (v) => `${45 - v * 80}cqw`);

  return (
    <div ref={ref} aria-hidden className="relative select-none overflow-hidden [container-type:inline-size]">
      <div className="relative h-[13.5cqw]">
        <span
          className={`${WORD} bg-[linear-gradient(180deg,hsl(220_14%_62%/0.34),hsl(228_14%_30%/0.10)_70%)] [-webkit-text-stroke:1px_hsl(0_0%_100%/0.09)]`}
        >
          SkillStreak
        </span>
        <motion.div
          className="absolute inset-y-0 left-0 w-[45cqw] overflow-hidden will-change-transform [mask-image:linear-gradient(100deg,transparent,#000_42%,#000_58%,transparent)]"
          style={{ x: reduce ? "35cqw" : out }}
        >
          <motion.span
            className={`${WORD} w-[100cqw] bg-[linear-gradient(180deg,hsl(210_40%_98%),hsl(var(--aurora-3)/0.5)_60%,hsl(228_20%_40%/0.4))]`}
            style={{ x: reduce ? "-35cqw" : back }}
          >
            SkillStreak
          </motion.span>
        </motion.div>
      </div>
    </div>
  );
}
