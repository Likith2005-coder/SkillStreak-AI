"use client";

/**
 * Shared signal for the interactive hero.
 *
 * One press on the hero has to move three things at once: the aurora shader
 * (a shockwave through the light), the headline letters (the wave shoves
 * them outward) and a crisp ring in the DOM. They live in separate components,
 * so the hero publishes the press here and each one listens. Plain module
 * state and callbacks: nothing here causes a React render.
 */

export interface HeroPulse {
  /** Viewport (client) coordinates of the press. */
  x: number;
  y: number;
  /** 1 for a click, up to ~2.2 for a fully charged press-and-hold. */
  strength: number;
}

const listeners = new Set<(p: HeroPulse) => void>();

export const heroFx = {
  /** performance.now() of the pointer going down on the hero, or 0 when up. */
  downAt: 0,
  /** True while the WebGL aurora is running (it draws its own shockwave). */
  shaderLive: false,
  pulse(p: HeroPulse) {
    listeners.forEach((fn) => fn(p));
  },
  onPulse(fn: (p: HeroPulse) => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

/** How long a press takes to charge fully, in ms. */
export const CHARGE_MS = 900;

/** 0..1 charge of the current press. */
export function heroCharge(now: number): number {
  return heroFx.downAt ? Math.min(1, (now - heroFx.downAt) / CHARGE_MS) : 0;
}

/**
 * Radius of the shockwave front, as a fraction of the hero's height, `age`
 * seconds after the press. Shared by the shader and the letters so the
 * letters jump exactly as the light reaches them.
 */
export const WAVE_REACH = 1.15;
export const WAVE_RATE = 0.95;
export const WAVE_LIFE = 2.2;
export function waveRadius(age: number): number {
  return WAVE_REACH * (1 - Math.exp(-age * WAVE_RATE));
}
