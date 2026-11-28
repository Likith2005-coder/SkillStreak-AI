"use client";

/**
 * The hero's living light: a full-bleed WebGL aurora. One fragment shader on
 * one quad, no three.js. Curtains of violet → blue → cyan → volt light drift
 * across the top of the page, rays shimmer through them, and the cursor
 * works the light: the curtains bow toward it, a flick drags and twists them,
 * its path is drawn as a decaying streak of volt light, a click sends a
 * shockwave ring through the whole field (heroFx), and a held press gathers
 * the light into a hot point before the release. Under the curtains a slow
 * bank of smoke (domain-warped noise) catches their colour, parts around the
 * cursor, and sinks past the camera as the page scrolls away.
 *
 * Cost control, in order of impact:
 *   - never runs on a software renderer (SwiftShader, llvmpipe, Microsoft
 *     Basic Render): there the "GPU" is the main thread, so the static CSS
 *     light behind the canvas shows instead
 *   - starts only once the page is idle, so it never competes with first paint
 *   - renders at ~half resolution (an aurora is soft; nobody sees the pixels),
 *     and at 30fps on phones
 *   - stops entirely when scrolled off-screen or the tab is hidden
 *   - phones / touch: the CSS aurora (soft light pools drifting on the
 *     compositor) instead of the shader
 *   - reduced motion / no WebGL: one still frame, or the CSS aurora behind
 *   - every interaction is a uniform on the same program: no second canvas,
 *     no extra pass, and no layout read per pointermove
 */

import { useEffect, useRef } from "react";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";
import { heroCharge, heroFx, WAVE_LIFE, WAVE_RATE, WAVE_REACH, type HeroPulse } from "./heroFx";

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const TRAIL = 20; // points in the pointer's light streak
const RIPPLES = 4; // shockwaves alive at once

const FRAG = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform vec2 u_vel;      // cursor velocity, uv per second (eased)
uniform float u_press;   // 0..1 charge of a press-and-hold
uniform float u_scroll;
uniform vec4 u_rip[${RIPPLES}];   // x, y, age in seconds (<0 = off), strength
uniform vec3 u_trail[${TRAIL}];   // x, y, life (1 at the head, 0 = gone)

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

float fbm3(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv0 = gl_FragCoord.xy / u_res;         // 0..1, y up: the real pixel
  float asp = u_res.x / u_res.y;
  vec2 q = vec2(uv0.x * asp, uv0.y);          // square units
  vec2 mq = vec2(u_mouse.x * asp, u_mouse.y);

  // Shockwaves: each press sends a ring out through the field. The ring
  // pushes the light outward as it passes (a refraction) and glows itself.
  float ring = 0.0;
  vec2 disp = vec2(0.0);
  for (int i = 0; i < ${RIPPLES}; i++){
    vec4 r = u_rip[i];
    if (r.z >= 0.0){
      vec2 d = q - vec2(r.x * asp, r.y);
      float dist = length(d);
      float rad = ${WAVE_REACH.toFixed(3)} * (1.0 - exp(-r.z * ${WAVE_RATE.toFixed(3)}));
      float fade = max(0.0, 1.0 - r.z / ${WAVE_LIFE.toFixed(3)});
      float w = 0.016 + r.z * 0.03;
      float band = exp(-pow((dist - rad) / w, 2.0)) * fade * fade * r.w;
      ring += band;
      disp += d / max(dist, 0.001) * min(band, 1.2) * 0.03;
    }
  }

  // The cursor drags the light along with it and twists it as it passes.
  vec2 dm = q - mq;
  float near = exp(-dot(dm, dm) * 6.0);
  float sp = min(length(u_vel), 2.0);
  vec2 uv = uv0 - vec2(disp.x / asp, disp.y) - u_vel * near * 0.085;
  float ang = near * clamp(u_vel.x, -2.0, 2.0) * 0.22;
  vec2 rel = vec2((uv.x - u_mouse.x) * asp, uv.y - u_mouse.y);
  rel = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * rel;
  uv = vec2(u_mouse.x + rel.x / asp, u_mouse.y + rel.y);

  // Scroll-out: the field narrows toward the centre and the curtains stretch
  // upward, as if the camera were leaving through them.
  float s = clamp(u_scroll, 0.0, 1.0);
  uv.x = (uv.x - 0.5) * (1.0 - 0.2 * s) + 0.5;
  uv.y *= 1.0 - 0.24 * s;

  vec2 p = uv; p.x *= asp;
  float t = u_time * 0.055;

  // Two curtains at different heights and speeds, warped by noise.
  float n1 = fbm(vec2(p.x * 1.4 + t, p.y * 0.7 - t * 0.6));
  float n2 = fbm(vec2(p.x * 2.1 - t * 0.8, p.y * 0.9 + t * 0.4) + 7.3);
  float y1 = 0.70 + 0.12 * sin(p.x * 1.2 + t * 2.6) + (n1 - 0.5) * 0.45;
  float y2 = 0.56 + 0.10 * sin(p.x * 1.7 - t * 2.1 + 1.7) + (n2 - 0.5) * 0.40;
  // The curtains bow toward the cursor's height in the column around it.
  float bow = exp(-pow((uv.x - u_mouse.x) * asp * 2.4, 2.0));
  y1 = mix(y1, u_mouse.y, bow * 0.30);
  y2 = mix(y2, u_mouse.y, bow * 0.22);
  float c1 = exp(-pow((uv.y - y1) * 4.2, 2.0));
  float c2 = exp(-pow((uv.y - y2) * 5.0, 2.0));

  // Vertical rays shimmering through the curtains.
  float rays = fbm(vec2(p.x * 7.0 + n1 * 2.5, t * 1.8));
  rays = 0.35 + 0.65 * smoothstep(0.25, 0.85, rays);
  rays = mix(rays, rays * rays * 1.7, s);

  // Spectrum by horizontal position + drift: violet, blue, cyan, volt.
  // Smooth and periodic (a sine, not fract) so the spectrum never jumps.
  float k = 0.5 + 0.5 * sin((p.x * 0.28 + n1 * 0.55 + t * 0.35) * 6.2831);
  vec3 violet = vec3(0.52, 0.30, 1.00);
  vec3 blue   = vec3(0.26, 0.44, 1.00);
  vec3 cyan   = vec3(0.16, 0.86, 0.96);
  vec3 volt   = vec3(0.68, 1.00, 0.26);
  vec3 colA = mix(violet, blue, smoothstep(0.0, 0.35, k));
  colA = mix(colA, cyan, smoothstep(0.35, 0.7, k));
  colA = mix(colA, volt, smoothstep(0.75, 1.0, k) * 0.7);
  vec3 colB = mix(blue, violet, smoothstep(0.2, 0.8, 1.0 - k));

  // The cursor gathers light toward itself: more when it moves fast, and
  // much more (and tighter) while a press is charging.
  float md2 = dot(dm, dm);
  float pull = (0.35 + 0.3 * sp + 0.8 * u_press) * exp(-md2 * (7.0 + 22.0 * u_press));
  float glow = min(ring, 1.25);
  float lift = 1.0 + glow * 1.1;

  vec3 base = vec3(0.010, 0.012, 0.018);
  vec3 col = base
    + colA * c1 * rays * (0.5 + pull) * lift
    + colB * c2 * rays * (0.3 + pull * 0.8) * lift;

  // Smoke: fog whose coordinates are bent by two cheaper noise fields, so it
  // folds and billows instead of sliding. The cursor pushes it aside, and
  // scrolling moves it faster than the curtains (it is nearer the camera).
  vec2 away = uv - u_mouse;
  vec2 sm = vec2(p.x * 1.15, uv.y * 1.5 - u_scroll * 0.9);
  sm += away * exp(-dot(away, away) * 12.0) * 0.9;
  vec2 warp = vec2(fbm3(sm * 1.5 + vec2(t * 0.9, -t * 0.5)),
                   fbm3(sm * 1.5 + vec2(-t * 0.6, t * 0.8) + 4.1));
  float smoke = smoothstep(0.30, 0.80, fbm3(sm * 1.6 + warp * 0.9 + vec2(0.0, -t * 1.1)));
  float bank = smoothstep(0.02, 0.34, uv.y) * (1.0 - smoothstep(0.5, 0.98, uv.y));
  vec3 lit = mix(vec3(0.42, 0.46, 0.60), colA, 0.45);
  col += lit * smoke * bank * (0.20 + pull * 0.9 + 0.25 * (c1 + c2) + glow * 0.6);

  // Fade into the page below and darken the edges.
  col *= smoothstep(0.08, 0.55, uv0.y);
  col *= 1.0 - 0.45 * pow(distance(uv0, vec2(0.5, 0.62)), 1.6);

  // Everything below is the visitor's own light, so it is added after the
  // fade: it stays visible low on the screen, where the aurora has gone.
  float floorFade = smoothstep(0.0, 0.14, uv0.y);
  vec3 spark = mix(cyan, volt, 0.6);

  // The shockwave's ring.
  col += spark * glow * 0.34 * floorFade;

  // A press charging: a hot point under the cursor.
  col += (spark * 0.8 + 0.25) * u_press * exp(-md2 * 520.0) * floorFade;

  // The streak: the pointer's recent path, drawn as a tapering line of volt
  // light with a soft halo. Nearest segment (max, not sum) so the joints
  // between segments do not bead.
  float core = 0.0, halo = 0.0;
  for (int i = 0; i < ${TRAIL - 1}; i++){
    vec3 a = u_trail[i];
    vec3 b = u_trail[i + 1];
    if (a.z > 0.0){
      vec2 pa = vec2(a.x * asp, a.y);
      vec2 ab = vec2(b.x * asp, b.y) - pa;
      float h = clamp(dot(q - pa, ab) / max(dot(ab, ab), 0.000001), 0.0, 1.0);
      vec2 dd = q - pa - ab * h;
      float d2 = dot(dd, dd);
      float life = mix(a.z, b.z, h);
      float w = 0.0022 + 0.0062 * life;
      core = max(core, life * exp(-d2 / (w * w)));
      halo = max(halo, life * exp(-d2 / (w * w * 34.0)));
    }
  }
  col += (volt * core * 1.05 + vec3(core * core * 0.55) + spark * halo * 0.20) * floorFade;

  gl_FragColor = vec4(col, 1.0);
}`;

export function AuroraShader({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotionSafe();

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // Phones and touch devices get the CSS aurora: compiling and running a
    // full-screen shader under a phone's CPU budget measurably delays the
    // page becoming interactive, and the drifting light reads the same there.
    if (window.matchMedia("(max-width: 767px), (pointer: coarse)").matches) {
      el.style.display = "none";
      return;
    }
    const gl = el.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) {
      el.style.display = "none"; // CSS fallback behind it shows instead
      return;
    }
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) {
      el.style.display = "none";
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      el.style.display = "none";
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uScroll = gl.getUniformLocation(prog, "u_scroll");
    const uVel = gl.getUniformLocation(prog, "u_vel");
    const uPress = gl.getUniformLocation(prog, "u_press");
    const uRip = gl.getUniformLocation(prog, "u_rip");
    const uTrail = gl.getUniformLocation(prog, "u_trail");

    // The canvas's place on screen, cached: refreshed on resize and scroll,
    // never read per pointermove.
    let rect = el.getBoundingClientRect();
    const reRect = () => {
      rect = el.getBoundingClientRect();
    };
    window.addEventListener("scroll", reRect, { passive: true });

    // Half resolution: the light is soft by nature.
    const SCALE = 0.5;
    const resize = () => {
      const w = Math.max(1, Math.round(el.clientWidth * SCALE));
      const h = Math.max(1, Math.round(el.clientHeight * SCALE));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(uRes, w, h);
      reRect();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Cursor, eased so the light glides rather than jumps. Positions are in
    // the canvas's own 0..1 space, y up.
    let mx = 0.5, my = 0.7, tx = 0.5, ty = 0.7;
    let vx = 0, vy = 0, press = 0;
    // The streak's head follows far more tightly than the light does.
    let hx = 0.5, hy = 0.7, seen = false, lastMoveAt = -1e9, lastPushAt = 0;
    const TRAIL_LIFE = 620; // ms a point of the streak stays lit
    const pts: { x: number; y: number; t: number }[] = [];
    const trail = new Float32Array(TRAIL * 3);
    const rip = new Float32Array(RIPPLES * 4);
    const waves: { x: number; y: number; t0: number; s: number }[] = [];

    const onMove = (e: PointerEvent) => {
      if (!rect.width || !rect.height) return;
      tx = (e.clientX - rect.left) / rect.width;
      ty = 1 - (e.clientY - rect.top) / rect.height;
      if (!seen) {
        // First sighting: the streak starts here, not at the centre.
        seen = true;
        hx = tx;
        hy = ty;
      }
      lastMoveAt = performance.now();
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const offPulse = heroFx.onPulse((p: HeroPulse) => {
      if (reduce) return;
      reRect();
      if (!rect.width || !rect.height) return;
      if (waves.length >= RIPPLES) waves.shift();
      waves.push({
        x: (p.x - rect.left) / rect.width,
        y: 1 - (p.y - rect.top) / rect.height,
        t0: performance.now(),
        s: p.strength,
      });
    });

    const start = performance.now() - 20000; // begin mid-flow, not at t=0
    const minFrameMs = window.matchMedia("(max-width: 767px)").matches ? 1000 / 30 : 0;
    let lastDraw = 0;
    let raf = 0;
    let visible = true;
    let started = false;
    const frame = (now: number) => {
      if (minFrameMs && now - lastDraw < minFrameMs) {
        raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.004, lastDraw ? (now - lastDraw) / 1000 : 0.016));
      lastDraw = now;
      const pmx = mx, pmy = my;
      mx += (tx - mx) * 0.05;
      my += (ty - my) * 0.05;
      // Velocity of the eased cursor, itself eased: a flick swirls the light
      // and it then settles, instead of snapping back.
      vx += ((mx - pmx) / dt - vx) * 0.12;
      vy += ((my - pmy) / dt - vy) * 0.12;
      const charge = reduce ? 0 : heroCharge(now);
      press += (charge - press) * (charge > press ? 0.25 : 0.12);

      // Streak: slot 0 is the live head, the rest are where it has been.
      hx += (tx - hx) * 0.34;
      hy += (ty - hy) * 0.34;
      const newest = pts[0];
      if (seen && now - lastPushAt > 26 && (!newest || Math.abs(newest.x - hx) + Math.abs(newest.y - hy) > 0.0015)) {
        pts.unshift({ x: hx, y: hy, t: now });
        if (pts.length > TRAIL - 1) pts.pop();
        lastPushAt = now;
      }
      trail[0] = hx;
      trail[1] = hy;
      trail[2] = reduce ? 0 : Math.max(0, 1 - (now - lastMoveAt) / TRAIL_LIFE);
      for (let i = 1; i < TRAIL; i++) {
        const pt = pts[i - 1];
        trail[i * 3] = pt ? pt.x : hx;
        trail[i * 3 + 1] = pt ? pt.y : hy;
        trail[i * 3 + 2] = pt && !reduce ? Math.max(0, 1 - (now - pt.t) / TRAIL_LIFE) : 0;
      }

      while (waves.length && (now - waves[0].t0) / 1000 > WAVE_LIFE) waves.shift();
      for (let i = 0; i < RIPPLES; i++) {
        const w = waves[i];
        rip[i * 4] = w ? w.x : 0;
        rip[i * 4 + 1] = w ? w.y : 0;
        rip[i * 4 + 2] = w ? (now - w.t0) / 1000 : -1;
        rip[i * 4 + 3] = w ? w.s : 0;
      }

      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform2f(uMouse, mx, my);
      gl.uniform2f(uVel, reduce ? 0 : vx, reduce ? 0 : vy);
      gl.uniform1f(uPress, press);
      gl.uniform4fv(uRip, rip);
      gl.uniform3fv(uTrail, trail);
      gl.uniform1f(uScroll, window.scrollY / window.innerHeight);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
    };

    // Fade the canvas in once it has a frame, over the CSS light.
    el.style.opacity = "0";
    el.style.transition = "opacity 1.2s ease";
    const begin = () => {
      started = true;
      heroFx.shaderLive = !reduce;
      if (reduce) {
        frame(performance.now()); // one still frame
        cancelAnimationFrame(raf);
        raf = 0;
      } else {
        raf = requestAnimationFrame(frame);
      }
      el.style.opacity = "1";
    };
    const hasIdle = "requestIdleCallback" in window;
    const idleId = hasIdle ? window.requestIdleCallback(begin, { timeout: 1500 }) : window.setTimeout(begin, 300);

    const resume = () => {
      if (started && !reduce && visible && !document.hidden && !raf) {
        lastDraw = 0; // no velocity spike from the time spent paused
        raf = requestAnimationFrame(frame);
      }
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resume();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", resume);

    return () => {
      cancelAnimationFrame(raf);
      if (hasIdle) window.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", reRect);
      document.removeEventListener("visibilitychange", resume);
      offPulse();
      heroFx.shaderLive = false;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [reduce]);

  return (
    <div aria-hidden className={cn("pointer-events-none", className)}>
      {/* CSS aurora: shown on phones and wherever the shader doesn't run.
          Pre-softened radial gradients drifting by transform only, so the
          compositor does all the work. */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="aurora-css absolute left-[-20%] top-[-10%] h-[70%] w-[80%] bg-[radial-gradient(closest-side,hsl(var(--aurora-1)/0.45),transparent)]" />
        <div className="aurora-css aurora-css-b absolute right-[-25%] top-[0%] h-[65%] w-[85%] bg-[radial-gradient(closest-side,hsl(var(--aurora-3)/0.3),transparent)]" />
        <div className="aurora-css aurora-css-c absolute left-[15%] top-[20%] h-[45%] w-[70%] bg-[radial-gradient(closest-side,hsl(var(--aurora-2)/0.35),transparent)]" />
      </div>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
