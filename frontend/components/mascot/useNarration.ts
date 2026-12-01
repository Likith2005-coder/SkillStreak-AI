"use client";

import { useEffect, useRef } from "react";
import { botReact, type BotMood } from "./bus";

const NARRATE_GAP = 4200;

/**
 * Section narration. `data-narrate="line"` (and optional `data-narrate-mood`)
 * on a section makes the bot say the line once per visit when the section
 * crosses the middle of the screen. Lines are spaced at least NARRATE_GAP
 * apart; a line that has to wait is dropped if its section has scrolled away
 * by then. Observer-driven: nothing runs per scroll frame.
 *
 * `key`: change it when the set of narrated sections changes (data landed),
 * so the new ones are observed.
 */
export function useNarration(active: boolean, firstLineAfter = 0, key: unknown = null) {
  const readyAt = useRef(0);
  // By line, so re-observing (a new `key`) never repeats one.
  const saidRef = useRef(new Set<string>());
  useEffect(() => {
    if (!active) return;
    if (!readyAt.current) readyAt.current = performance.now() + firstLineAfter;
    let lastAt = -Infinity;
    let timer = 0;
    let pending: Element | null = null;
    const said = saidRef.current;
    const done = (el: Element) => said.has(el.getAttribute("data-narrate") ?? "");
    const visible = new Set<Element>();

    const sayNow = (el: Element) => {
      const line = el.getAttribute("data-narrate");
      if (!line) return;
      said.add(line);
      lastAt = performance.now();
      const mood = (el.getAttribute("data-narrate-mood") || undefined) as BotMood | undefined;
      botReact({ say: line, mood, durationMs: 2400 });
    };
    const flush = () => {
      timer = 0;
      const el = pending;
      pending = null;
      // Only if it's still on screen; otherwise it can try again next time.
      if (el && visible.has(el) && !done(el)) sayNow(el);
    };
    const request = (el: Element) => {
      if (done(el)) return;
      const now = performance.now();
      const at = Math.max(lastAt + NARRATE_GAP, readyAt.current);
      if (now >= at && !pending) return sayNow(el);
      pending = el; // newest section wins the queue
      clearTimeout(timer);
      timer = window.setTimeout(flush, Math.max(0, at - now));
    };

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            visible.add(e.target);
            request(e.target);
          } else visible.delete(e.target);
        });
      },
      // a thin band across the middle of the screen
      { rootMargin: "-42% 0px -42% 0px" },
    );
    document.querySelectorAll("[data-narrate]").forEach((el) => io.observe(el));
    return () => {
      clearTimeout(timer);
      io.disconnect();
    };
  }, [active, firstLineAfter, key]);
}
