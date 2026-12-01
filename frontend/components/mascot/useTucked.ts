"use client";

import { useEffect, useState } from "react";

/** Height of the bottom band (px) the bot occupies, for making way. */
const AVOID_BAND = 132;

/**
 * True while a `[data-bot-avoid]` element (a CTA row) passes through the
 * bot's corner: in the bottom band of the screen AND horizontally under the
 * bot. On phones that's every full-width CTA; on desktop only rows that reach
 * the right edge (e.g. the footer links on narrower laptops). `side` is the
 * corner the bot lives in.
 */
export function useTucked(
  active: boolean,
  box: React.RefObject<HTMLDivElement>,
  side: "left" | "right" = "right",
  band = AVOID_BAND,
) {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    if (!active) return;
    let io: IntersectionObserver | null = null;
    const under = new Set<Element>();
    const build = () => {
      io?.disconnect();
      under.clear();
      setTucked(false);
      io = new IntersectionObserver(
        (entries) => {
          // Read once per observer callback (a CTA entering or leaving the
          // band), never per scroll frame.
          const b = box.current?.getBoundingClientRect();
          const botLeft = b?.left ?? window.innerWidth;
          const botRight = b?.right ?? 0;
          entries.forEach((e) => {
            const r = e.boundingClientRect;
            const overlaps = side === "right" ? r.right > botLeft - 8 : r.left < botRight + 8;
            if (e.isIntersecting && overlaps) under.add(e.target);
            else under.delete(e.target);
          });
          setTucked(under.size > 0);
        },
        // Observe only the bottom band of the viewport the bot sits in.
        { rootMargin: `-${Math.max(0, window.innerHeight - band)}px 0px 0px 0px` },
      );
      document.querySelectorAll("[data-bot-avoid]").forEach((el) => io!.observe(el));
    };
    build();
    let t = 0;
    const onResize = () => {
      clearTimeout(t);
      t = window.setTimeout(build, 200);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      io?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [active, box, side, band]);
  return tucked;
}
