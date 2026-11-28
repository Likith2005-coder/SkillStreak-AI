"use client";

/**
 * The SkillStreak mark as a lit 3D object, with nine nodes (the nine domains)
 * in orbit around it. Raw WebGL, no three.js: one small extruded ribbon, a
 * disc for the mark's node, and nine point sprites.
 *
 * Scroll assembles it: as the object rises into view the path draws itself
 * from its tail, row by row, while it turns to face the camera; the orbiting
 * nodes fall in from a wide, loose orbit to a tight one, and the mark's own
 * node lands last. Once built it sways slowly, leans toward the cursor, and a
 * band of light crosses its face every few seconds.
 *
 * Cost control (the AuroraShader pattern): wide screens with a fine pointer
 * and a real GPU only, started when the page is idle, one rAF loop that stops
 * off-screen and on hidden tabs. Everywhere else, and under it until the
 * first frame, the flat glowing mark shows instead. Reduced motion keeps that
 * flat mark: the 3D one never starts.
 */

import { useEffect, useRef } from "react";
import { Mark } from "@/components/brand/Mark";
import {
  MARK_NODE,
  MARK_POINTS,
  MARK_STROKE,
  offsetPolyline,
  truncatePolyline,
  type Pt,
} from "@/components/brand/geometry";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";

// Grid units to scene units: centred, y up, the mark about 2 units tall.
const UNIT = 8.8;
const toScene = ([x, y]: Pt): Pt => [(x - 12) / UNIT, (12 - y) / UNIT];
const LINE = MARK_POINTS.map(toScene);
const HALF = MARK_STROKE / 2 / UNIT;
const NODE: Pt = toScene([MARK_NODE.cx, MARK_NODE.cy]);
const NODE_R = MARK_NODE.r / UNIT;
const DEPTH = 0.2;

const wall = (out: number[], [ax, ay]: Pt, [bx, by]: Pt) => {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (by - ay) / len;
  const ny = -(bx - ax) / len;
  const quad: [number, number, number][] = [
    [ax, ay, DEPTH], [bx, by, DEPTH], [bx, by, -DEPTH],
    [ax, ay, DEPTH], [bx, by, -DEPTH], [ax, ay, -DEPTH],
  ];
  // The fragment shader turns normals toward the viewer, so winding is free.
  quad.forEach(([x, y, z]) => out.push(x, y, z, nx, ny, 0));
};

/** Interleaved position + normal for the first `fraction` of the extruded path (flat shaded). */
function ribbonMesh(fraction: number): Float32Array {
  const pts = truncatePolyline(LINE, fraction);
  if (pts.length < 2) return new Float32Array(0);
  const out: number[] = [];
  const { left, right } = offsetPolyline(pts, HALF);
  for (let i = 0; i < pts.length - 1; i++) {
    for (const side of [1, -1]) {
      for (const [x, y] of [left[i], right[i], right[i + 1], left[i], right[i + 1], left[i + 1]]) {
        out.push(x, y, side * DEPTH, 0, 0, side);
      }
    }
    wall(out, left[i], left[i + 1]);
    wall(out, right[i], right[i + 1]);
  }
  wall(out, left[0], right[0]);
  wall(out, left[pts.length - 1], right[pts.length - 1]);
  return new Float32Array(out);
}

/** The mark's node: a short cylinder with a smooth rim, centred on the origin. */
function discMesh(): Float32Array {
  const out: number[] = [];
  const N = 40;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    for (const side of [1, -1]) {
      out.push(0, 0, side * DEPTH, 0, 0, side);
      out.push(c0 * NODE_R, s0 * NODE_R, side * DEPTH, 0, 0, side);
      out.push(c1 * NODE_R, s1 * NODE_R, side * DEPTH, 0, 0, side);
    }
    const rim: [number, number, number][] = [
      [c0, s0, 1], [c1, s1, 1], [c1, s1, -1],
      [c0, s0, 1], [c1, s1, -1], [c0, s0, -1],
    ];
    rim.forEach(([c, s, z]) => out.push(c * NODE_R, s * NODE_R, z * DEPTH, c, s, 0));
  }
  return new Float32Array(out);
}

// Shared by both programs: camera 5.4 units back, 34° field of view.
const PROJECT = `
uniform float u_aspect;
vec4 project(vec3 p){
  p.z -= 5.4;
  float f = 3.27, n = 0.5, far = 20.0;
  return vec4(p.x * f / u_aspect, p.y * f, p.z * (far + n) / (n - far) + 2.0 * far * n / (n - far), -p.z);
}`;

const MARK_VERT = `
attribute vec3 a_pos;
attribute vec3 a_nrm;
uniform vec2 u_rot;   // x: pitch, y: yaw
uniform float u_scale;
uniform vec3 u_part;  // xy: where this part sits on the mark, z: its own scale
varying vec3 v_n;
varying vec3 v_p;
varying vec3 v_o;
${PROJECT}
vec3 turn(vec3 v){
  float cy = cos(u_rot.y), sy = sin(u_rot.y), cx = cos(u_rot.x), sx = sin(u_rot.x);
  v = vec3(v.x * cy + v.z * sy, v.y, v.z * cy - v.x * sy);
  return vec3(v.x, v.y * cx - v.z * sx, v.z * cx + v.y * sx);
}
void main(){
  v_o = vec3(a_pos.xy * u_part.z + u_part.xy, a_pos.z * u_part.z);
  vec3 p = turn(v_o * u_scale);
  v_n = turn(a_nrm);
  v_p = p - vec3(0.0, 0.0, 5.4);
  gl_Position = project(p);
}`;

// Volt metal: a lit body, a key light from the upper left, a diagonal band of
// reflected light that slides across each face as the mark turns, a cyan rim,
// and a narrow sweep of light that travels across the mark on a timer.
const MARK_FRAG = `
precision mediump float;
uniform float u_sweep;
varying vec3 v_n;
varying vec3 v_p;
varying vec3 v_o;
void main(){
  vec3 n = normalize(v_n);
  vec3 v = normalize(-v_p);
  if (dot(n, v) < 0.0) n = -n;
  vec3 l = normalize(vec3(-0.55, 0.8, 0.65));
  float diff = max(dot(n, l), 0.0);
  float spec = pow(max(dot(n, normalize(l + v)), 0.0), 42.0);
  vec3 r = reflect(-v, n);
  float band = r.x * 1.1 + r.y - 0.3;
  float sky = exp(-band * band * 14.0);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
  float d = v_o.x * 0.8 + v_o.y * 0.6 - u_sweep;
  float sweep = exp(-d * d * 22.0);
  vec3 volt = vec3(0.68, 1.0, 0.26);
  vec3 col = volt * (0.6 + 0.55 * diff) * (0.92 + 0.08 * v_o.y)
    + vec3(0.9, 1.0, 0.7) * sky * 0.5
    + vec3(1.0) * spec * 0.9
    + vec3(0.95, 1.0, 0.82) * sweep * 0.7
    + vec3(0.16, 0.86, 0.96) * rim * 0.6;
  gl_FragColor = vec4(col, 1.0);
}`;

const NODE_VERT = `
attribute vec3 a_pos;
uniform float u_px;
${PROJECT}
void main(){
  gl_Position = project(a_pos);
  gl_PointSize = u_px / gl_Position.w;
}`;

const NODE_FRAG = `
precision mediump float;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(0.34, 0.24, d);
  float halo = pow(max(1.0 - d, 0.0), 2.2);
  vec3 col = mix(vec3(0.16, 0.86, 0.96), vec3(0.94, 1.0, 1.0), core);
  float a = max(core, halo * 0.55);
  gl_FragColor = vec4(col * a, a);
}`;

// Nine nodes on three tilted rings: [ring tilt (rad), phase, speed].
const NODES: [number, number, number][] = Array.from({ length: 9 }, (_, i) => {
  const ring = i % 3;
  return [[0.32, -0.5, 1.15][ring], (i / 9) * Math.PI * 2 + ring * 0.7, [0.34, -0.26, 0.2][ring]];
});

export function MarkOrbit({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();

  useEffect(() => {
    const el = canvas.current;
    const flatEl = flat.current;
    if (!el || reduce) return;
    if (!window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) return;
    const gl = el.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "low-power" });
    if (!gl || gl.isContextLost()) return;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return;
    }

    const program = (vert: string, frag: string) => {
      const prog = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
        const sh = gl.createShader(type)!;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        gl.attachShader(prog, sh);
      }
      gl.linkProgram(prog);
      return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
    };
    const mark = program(MARK_VERT, MARK_FRAG);
    const node = program(NODE_VERT, NODE_FRAG);
    if (!mark || !node) return;

    // The ribbon is rebuilt (a few dozen triangles) whenever its drawn length changes.
    const ribbonBuf = gl.createBuffer();
    let ribbonVerts = 0;
    let ribbonDrawn = -1;
    const disc = discMesh();
    const discBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, discBuf);
    gl.bufferData(gl.ARRAY_BUFFER, disc, gl.STATIC_DRAW);
    const nodePos = new Float32Array(NODES.length * 3);
    const nodeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nodePos, gl.DYNAMIC_DRAW);

    const mPos = gl.getAttribLocation(mark, "a_pos");
    const mNrm = gl.getAttribLocation(mark, "a_nrm");
    const nPos = gl.getAttribLocation(node, "a_pos");
    const uni = (prog: WebGLProgram, name: string) => gl.getUniformLocation(prog, name);
    const mAspect = uni(mark, "u_aspect"), mRot = uni(mark, "u_rot"), mScale = uni(mark, "u_scale");
    const mPart = uni(mark, "u_part"), mSweep = uni(mark, "u_sweep");
    const nAspect = uni(node, "u_aspect"), nPx = uni(node, "u_px");

    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    let aspect = 1;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(el.clientWidth * dpr));
      const h = Math.max(1, Math.round(el.clientHeight * dpr));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
        gl.viewport(0, 0, w, h);
      }
      aspect = w / h;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Cursor lean, eased.
    let mx = 0, my = 0, tx = 0, ty = 0;
    const onMove = (e: PointerEvent) => {
      tx = e.clientX / window.innerWidth - 0.5;
      ty = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const draw = (now: number) => {
      const t = now / 1000;
      // Where the object sits in the viewport: 1 at the bottom edge, 0 at the top.
      const r = el.getBoundingClientRect();
      const c = (r.top + r.height / 2) / window.innerHeight;
      const a = Math.min(1, Math.max(0, (1.05 - c) / 0.5));
      const built = a * a * (3 - 2 * a);
      // The path is fully drawn 80% of the way in; the node lands over the rest.
      const drawn = Math.min(1, built / 0.8);
      const landed = Math.min(1, Math.max(0, (built - 0.8) / 0.2));
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Mark: opaque, writes depth so the orbiting nodes can pass behind it.
      gl.useProgram(mark);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.enableVertexAttribArray(mPos);
      gl.enableVertexAttribArray(mNrm);
      gl.uniform1f(mAspect, aspect);
      // It turns in from the side, then only sways: the mark never shows its back.
      const yaw = (1 - built) * -1.25 + (0.5 - c) * 0.9 + Math.sin(t * 0.5) * 0.16 + mx * 0.6 - 0.12;
      gl.uniform2f(mRot, 0.1 + my * 0.35, yaw);
      gl.uniform1f(mScale, 0.7 + 0.3 * built);
      // Light sweep: crosses in the first 1.4 s of every 6 s, then rests off the mark.
      const s = Math.min(1, (t % 6) / 1.4);
      gl.uniform1f(mSweep, -2.2 + 4.4 * (1 - Math.pow(1 - s, 3)));

      gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuf);
      if (Math.abs(drawn - ribbonDrawn) > 0.002) {
        const mesh = ribbonMesh(drawn);
        gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.DYNAMIC_DRAW);
        ribbonVerts = mesh.length / 6;
        ribbonDrawn = drawn;
      }
      if (ribbonVerts) {
        gl.vertexAttribPointer(mPos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(mNrm, 3, gl.FLOAT, false, 24, 12);
        gl.uniform3f(mPart, 0, 0, 1);
        gl.drawArrays(gl.TRIANGLES, 0, ribbonVerts);
      }
      if (landed > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, discBuf);
        gl.vertexAttribPointer(mPos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(mNrm, 3, gl.FLOAT, false, 24, 12);
        gl.uniform3f(mPart, NODE[0], NODE[1], 1 - Math.pow(1 - landed, 3));
        gl.drawArrays(gl.TRIANGLES, 0, disc.length / 6);
      }

      // Nodes: wide and loose before the object is built, a tight orbit after.
      const radius = 1.9 + (1 - built) * 1.6;
      NODES.forEach(([tilt, phase, speed], i) => {
        const ang = phase + t * speed + (0.5 - c) * 1.4;
        const x = Math.cos(ang) * radius;
        const z = Math.sin(ang) * radius;
        nodePos[i * 3] = x * Math.cos(tilt);
        nodePos[i * 3 + 1] = x * Math.sin(tilt) + my * -0.2;
        nodePos[i * 3 + 2] = z;
      });
      gl.useProgram(node);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, nodePos);
      gl.disableVertexAttribArray(mNrm);
      gl.enableVertexAttribArray(nPos);
      gl.vertexAttribPointer(nPos, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1f(nAspect, aspect);
      gl.uniform1f(nPx, el.height * (0.2 + 0.12 * built));
      gl.drawArrays(gl.POINTS, 0, NODES.length);
    };

    let raf = 0;
    let visible = false;
    let started = false;
    const frame = (now: number) => {
      draw(now);
      raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
    };
    const resume = () => {
      if (started && visible && !document.hidden && !raf) raf = requestAnimationFrame(frame);
    };
    const begin = () => {
      started = true;
      draw(performance.now());
      el.style.opacity = "1";
      if (flatEl) flatEl.style.opacity = "0";
      resume();
    };
    const hasIdle = "requestIdleCallback" in window;
    const idleId = hasIdle ? window.requestIdleCallback(begin, { timeout: 1500 }) : window.setTimeout(begin, 300);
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
      document.removeEventListener("visibilitychange", resume);
      // Hand the stage back to the flat mark before the context goes.
      el.style.opacity = "0";
      if (flatEl) flatEl.style.opacity = "1";
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [reduce]);

  return (
    <div aria-hidden className={cn("pointer-events-none relative", className)}>
      {/* Volt light pooled behind the object. */}
      <div className="absolute left-1/2 top-1/2 h-[70%] w-[min(34rem,80%)] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,hsl(var(--primary)/0.16),hsl(var(--aurora-3)/0.06)_55%,transparent)]" />
      {/* Flat mark: shown until (and wherever) the 3D one doesn't run. */}
      <div ref={flat} className="absolute inset-0 flex items-center justify-center transition-opacity duration-700">
        <Mark className="h-32 w-32 text-primary [filter:drop-shadow(0_0_28px_hsl(var(--primary)/0.6))]" />
      </div>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-700" />
    </div>
  );
}
