"use client";

/**
 * The parts of the hero that answer the pointer, outside the shader:
 *
 *   Chars           a word split into letters the field can move
 *   useLetterField  the headline as a field of sprung bodies: letters lean
 *                   away from the cursor and warm toward volt, and a press
 *                   sends a wave through them in step with the shader's ring
 *   Magnetic        a CTA that leans toward the cursor, with a sheen that
 *                   tracks it across the button face
 *   PulseRings      a hairline ring per press (and the whole effect on
 *                   phones, where the shader does not run)
 *   useTiltLight    phones: the CSS aurora shifts with device tilt, only
 *                   where the browser needs no permission prompt for it
 *
 * Everything writes transforms/opacity straight to the DOM from one rAF per
 * feature; nothing sets React state on pointermove, and each loop stops when
 * its bodies are at rest. None of it runs under reduced motion.
 */

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";
import { heroFx, waveRadius, WAVE_LIFE, type HeroPulse } from "./heroFx";

/* ── Letters ─────────────────────────────────────────────────────────── */

/**
 * A word as individually movable letters. Screen readers get the word once
 * (the letters are hidden from them); `decorative` drops that copy for
 * duplicates such as a glow layer.
 */
export function Chars({ text, tint = true, decorative = false }: { text: string; tint?: boolean; decorative?: boolean }) {
  return (
    <>
      {!decorative && <span className="sr-only">{text}</span>}
      <span aria-hidden className="whitespace-nowrap">
        {Array.from(text).map((c, i) =>
          c === " " ? (
            " "
          ) : (
            <span key={i} data-hero-char={tint ? "tint" : ""} className="inline-block will-change-transform">
              {c}
            </span>
          ),
        )}
      </span>
    </>
  );
}

interface Body {
  el: HTMLElement;
  tint: boolean;
  letter: boolean; // a single glyph (it may turn); whole words only shift
  cx: number; // rest centre, relative to the field root
  cy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  s: number; // 0..1 nearness to the cursor (scale + tint)
  shade: number; // last tint step written
}

const FAR = -1e5;

export function useLetterField(root: RefObject<HTMLElement>, enabled: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;

    let bodies: Body[] = [];
    let fontPx = 96;
    let px = FAR, py = FAR;
    let raf = 0, last = 0, lastMeasure = -1e9;
    let onScreen = true;
    const waves: (HeroPulse & { t0: number })[] = [];

    // Rest positions come from the live rects minus each letter's own offset,
    // so they survive ancestors that are transformed (the word's entrance,
    // the scroll-out scale). Re-read a few times a second while awake, since
    // the rotating word keeps changing the line's width.
    const measure = () => {
      const rr = el.getBoundingClientRect();
      fontPx = parseFloat(getComputedStyle(el).fontSize) || 96;
      const known = new Map(bodies.map((b) => [b.el, b]));
      bodies = Array.from(el.querySelectorAll<HTMLElement>("[data-hero-char]")).map((node) => {
        const b = known.get(node) ?? {
          el: node, tint: node.dataset.heroChar === "tint", letter: node.childElementCount === 0,
          cx: 0, cy: 0, x: 0, y: 0, vx: 0, vy: 0, s: 0, shade: 0,
        };
        const r = node.getBoundingClientRect();
        b.cx = r.left + r.width / 2 - b.x - rr.left;
        b.cy = r.top + r.height / 2 - b.y - rr.top;
        return b;
      });
    };

    const tick = (now: number) => {
      const dt = Math.min(2.5, last ? (now - last) / 16.667 : 1);
      last = now;
      if (now - lastMeasure > 280) {
        measure();
        lastMeasure = now;
      }
      const rr = el.getBoundingClientRect();
      const lx = px - rr.left, ly = py - rr.top;
      const R = Math.max(110, fontPx * 1.7); // the cursor's reach
      const PUSH = fontPx * 0.17;
      const KICK = fontPx * 0.17;
      const H = window.innerHeight * 1.08; // the aurora canvas's height
      while (waves.length && (now - waves[0].t0) / 1000 > WAVE_LIFE * 0.7) waves.shift();

      let energy = 0;
      for (const b of bodies) {
        let tx = 0, ty = 0, ts = 0;
        const dx = b.cx - lx, dy = b.cy - ly;
        const d = Math.hypot(dx, dy);
        if (d < R) {
          const f = (1 - d / R) ** 2;
          const inv = 1 / (d || 1);
          tx = dx * inv * f * PUSH;
          ty = dy * inv * f * PUSH;
          ts = f;
        }
        for (const w of waves) {
          const age = (now - w.t0) / 1000;
          const wx = b.cx - (w.x - rr.left), wy = b.cy - (w.y - rr.top);
          const wd = Math.hypot(wx, wy) || 1;
          const front = waveRadius(age) * H;
          const fade = Math.max(0, 1 - age / (WAVE_LIFE * 0.7));
          // A band wide enough that neighbouring letters ride it together, and
          // whole words (which would collide with the next word) take less.
          const band = Math.exp(-(((wd - front) / (fontPx * 2.2)) ** 2)) * fade * Math.min(w.strength, 1.6) * (b.letter ? 1 : 0.35);
          tx += (wx / wd) * band * KICK;
          ty += (wy / wd) * band * KICK;
          ts = Math.max(ts, Math.min(1, band * 0.8));
        }
        // A slightly underdamped spring: letters overshoot a touch, then settle.
        b.vx = (b.vx + (tx - b.x) * 0.15 * dt) * Math.pow(0.74, dt);
        b.vy = (b.vy + (ty - b.y) * 0.15 * dt) * Math.pow(0.74, dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.s += (ts - b.s) * Math.min(1, 0.2 * dt);
        energy += Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.vx) + Math.abs(b.vy) + b.s;
        b.el.style.transform =
          `translate3d(${b.x.toFixed(2)}px,${b.y.toFixed(2)}px,0) rotate(${(b.letter ? Math.max(-6, Math.min(6, b.x * 0.3)) : 0).toFixed(2)}deg) scale(${(1 + b.s * 0.09).toFixed(3)})`;
        if (b.tint) {
          const shade = Math.round(b.s * 12);
          if (shade !== b.shade) {
            b.shade = shade;
            b.el.style.color = shade
              ? `color-mix(in srgb, hsl(var(--primary)) ${shade * 3.5}%, hsl(var(--foreground)))`
              : "";
          }
        }
      }

      if (energy < 0.08 && !waves.length) {
        for (const b of bodies) {
          b.x = b.y = b.vx = b.vy = b.s = 0;
          b.el.style.transform = "";
          if (b.tint && b.shade) {
            b.shade = 0;
            b.el.style.color = "";
          }
        }
        raf = 0;
        last = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      wake();
    };
    // A finger lifting (or the browser taking the gesture for a scroll)
    // releases the letters; so does the mouse leaving the window.
    const onRelease = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") {
        px = py = FAR;
        wake();
      }
    };
    const onLeave = () => {
      px = py = FAR;
      wake();
    };
    const offPulse = heroFx.onPulse((p) => {
      if (waves.length >= 4) waves.shift();
      waves.push({ ...p, t0: performance.now() });
      wake();
    });
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
    });
    io.observe(el);

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    window.addEventListener("pointerup", onRelease, { passive: true });
    window.addEventListener("pointercancel", onRelease, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      offPulse();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      for (const b of bodies) {
        b.el.style.transform = "";
        b.el.style.color = "";
      }
    };
  }, [root, enabled]);
}

/* ── Magnetic CTA ────────────────────────────────────────────────────── */

/**
 * Wraps a button so it leans toward a nearby cursor and carries a sheen that
 * follows the cursor across its face. Mouse only; touch and reduced motion
 * get the plain button.
 */
export function Magnetic({
  children,
  className,
  strength = 0.28,
  sheen = "rgb(255 255 255 / 0.34)",
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
  /** Colour of the tracking light. */
  sheen?: string;
}) {
  const reduce = useReducedMotionSafe();
  const wrap = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 220, damping: 16, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 220, damping: 16, mass: 0.5 });

  useEffect(() => {
    const el = wrap.current;
    if (reduce || !el || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const REACH = 64; // px beyond the button's edge where the pull begins
    let near = false;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      // The rect includes the current lean; take it back out for a fixed centre.
      const cx = r.left + r.width / 2 - sx.get();
      const cy = r.top + r.height / 2 - sy.get();
      const dx = e.clientX - cx, dy = e.clientY - cy;
      const inside = Math.abs(dx) < r.width / 2 + REACH && Math.abs(dy) < r.height / 2 + REACH;
      if (!inside) {
        if (near) {
          near = false;
          x.set(0);
          y.set(0);
          if (light.current) light.current.style.opacity = "0";
        }
        return;
      }
      near = true;
      x.set(dx * strength);
      y.set(dy * strength);
      if (light.current) {
        light.current.style.opacity = "1";
        light.current.style.setProperty("--lx", `${e.clientX - r.left}px`);
        light.current.style.setProperty("--ly", `${e.clientY - r.top}px`);
      }
    };
    const reset = () => {
      near = false;
      x.set(0);
      y.set(0);
      if (light.current) light.current.style.opacity = "0";
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", reset, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", reset);
      document.documentElement.removeEventListener("pointerleave", reset);
    };
  }, [reduce, strength, x, y, sx, sy]);

  return (
    <motion.div
      ref={wrap}
      style={reduce ? undefined : { x: sx, y: sy }}
      className={cn("relative rounded-xl", className)}
    >
      {children}
      <span
        ref={light}
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] opacity-0 transition-opacity duration-300"
        style={{ background: `radial-gradient(110px circle at var(--lx, 50%) var(--ly, 50%), ${sheen}, transparent 70%)` }}
      />
    </motion.div>
  );
}

/* ── Press rings ─────────────────────────────────────────────────────── */

/**
 * One expanding hairline ring per press, drawn in the DOM so its edge is
 * crisp over the half-resolution shader. Where the shader is not running
 * (phones, software GL) a soft bloom is added so the press still lands.
 * Web Animations on transform/opacity only; each ring removes itself.
 */
export function PulseRings() {
  const reduce = useReducedMotionSafe();
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = layer.current;
    if (reduce || !el) return;
    return heroFx.onPulse((p) => {
      const r = el.getBoundingClientRect();
      const size = Math.min(1100, Math.max(window.innerWidth, 520) * 0.85) * (0.8 + 0.2 * p.strength);
      const spawn = (cls: string, from: number, ms: number, peak: number) => {
        const ring = document.createElement("span");
        ring.className = `pointer-events-none absolute rounded-full ${cls}`;
        ring.style.cssText = `left:${p.x - r.left - size / 2}px;top:${p.y - r.top - size / 2}px;width:${size}px;height:${size}px;will-change:transform,opacity`;
        el.appendChild(ring);
        const anim = ring.animate(
          [
            { transform: `scale(${from})`, opacity: peak },
            { transform: "scale(1)", opacity: 0 },
          ],
          { duration: ms, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "forwards" },
        );
        anim.onfinish = anim.oncancel = () => ring.remove();
      };
      spawn("border border-primary/70", 0.02, 1100 + 250 * p.strength, 0.9);
      if (!heroFx.shaderLive) {
        spawn("bg-[radial-gradient(closest-side,transparent_52%,hsl(var(--aurora-3)/0.4)_78%,hsl(var(--primary)/0.3)_90%,transparent)]", 0.04, 1300, 1);
        spawn("bg-[radial-gradient(closest-side,hsl(var(--primary)/0.35),transparent_70%)]", 0.1, 700, 0.9);
      }
    });
  }, [reduce]);

  return <div ref={layer} aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden" />;
}

/* ── Device tilt (phones) ────────────────────────────────────────────── */

/**
 * Phones: lean the device and the hero's light leans with it. Only on
 * browsers that deliver orientation without a permission prompt (iOS asks,
 * so it is skipped there). Writes two CSS variables on `target`, eased.
 */
export function useTiltLight(target: RefObject<HTMLElement>, enabled: boolean) {
  useEffect(() => {
    const el = target.current;
    if (!enabled || !el) return;
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const DOE = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & { requestPermission?: unknown }) | undefined;
    if (!DOE || typeof DOE.requestPermission === "function") return;

    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, base: number | null = null;
    const step = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      el.style.setProperty("--tilt-x", `${cx.toFixed(2)}px`);
      el.style.setProperty("--tilt-y", `${cy.toFixed(2)}px`);
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.1 ? requestAnimationFrame(step) : 0;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null || document.hidden) return;
      if (base == null) base = e.beta; // however the phone is being held is "level"
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      tx = clamp(e.gamma / 28) * 34;
      ty = clamp((e.beta - base) / 28) * 26;
      if (!raf) raf = requestAnimationFrame(step);
    };
    window.addEventListener("deviceorientation", onTilt, { passive: true });
    return () => {
      window.removeEventListener("deviceorientation", onTilt);
      cancelAnimationFrame(raf);
    };
  }, [target, enabled]);
}
