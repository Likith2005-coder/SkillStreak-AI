"use client";

/**
 * The SkillStreak bolt as a lit 3D object, with nine nodes (the nine domains)
 * in orbit around it. Raw WebGL, no three.js: one extruded mesh of 40
 * triangles and nine point sprites.
 *
 * Scroll assembles it: as the object rises into view the nodes fall in from a
 * wide, loose orbit to a tight one while the bolt grows and turns to face the
 * camera, then it keeps turning with the page. Between scrolls it drifts
 * slowly and leans toward the cursor.
 *
 * Cost control (the AuroraShader pattern): wide screens with a fine pointer
 * and a real GPU only, started when the page is idle, one rAF loop that stops
 * off-screen and on hidden tabs. Everywhere else, and under it until the
 * first frame, a flat glowing bolt shows instead. Reduced motion keeps that
 * flat bolt: the 3D one never starts.
 */

import { useEffect, useRef } from "react";
import { Zap } from "lucide-react";
import { useReducedMotionSafe } from "@/hooks/useReducedMotionSafe";
import { cn } from "@/lib/utils";

// The lucide "zap" outline (24-unit grid), centred, y up, about 2 units tall.
const OUTLINE: [number, number][] = [
  [13, 2], [3, 14], [12, 14], [11, 22], [21, 10], [12, 10],
].map(([x, y]) => [(x - 12) / 10, (12 - y) / 10]);
// The outline is concave at two corners, so it is cut into triangles by hand.
const FACE = [0, 1, 5, 1, 2, 5, 5, 2, 4, 2, 3, 4];
const DEPTH = 0.22;

/** Interleaved position + normal for the extruded bolt (flat shaded). */
function boltMesh(): Float32Array {
  const out: number[] = [];
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => out.push(x, y, z, nx, ny, nz);
  for (const side of [1, -1]) {
    for (const i of FACE) push(OUTLINE[i][0], OUTLINE[i][1], side * DEPTH, 0, 0, side);
  }
  OUTLINE.forEach(([ax, ay], i) => {
    const [bx, by] = OUTLINE[(i + 1) % OUTLINE.length];
    const len = Math.hypot(bx - ax, by - ay);
    // The outline runs anticlockwise, so its outward normal is (dy, -dx).
    const nx = (by - ay) / len;
    const ny = -(bx - ax) / len;
    const quad: [number, number, number][] = [
      [ax, ay, DEPTH], [bx, by, DEPTH], [bx, by, -DEPTH],
      [ax, ay, DEPTH], [bx, by, -DEPTH], [ax, ay, -DEPTH],
    ];
    quad.forEach(([x, y, z]) => push(x, y, z, nx, ny, 0));
  });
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

const BOLT_VERT = `
attribute vec3 a_pos;
attribute vec3 a_nrm;
uniform vec2 u_rot;   // x: pitch, y: yaw
uniform float u_scale;
varying vec3 v_n;
varying vec3 v_p;
${PROJECT}
vec3 turn(vec3 v){
  float cy = cos(u_rot.y), sy = sin(u_rot.y), cx = cos(u_rot.x), sx = sin(u_rot.x);
  v = vec3(v.x * cy + v.z * sy, v.y, v.z * cy - v.x * sy);
  return vec3(v.x, v.y * cx - v.z * sx, v.z * cx + v.y * sx);
}
void main(){
  vec3 p = turn(a_pos * u_scale);
  v_n = turn(a_nrm);
  v_p = p - vec3(0.0, 0.0, 5.4);
  gl_Position = project(p);
}`;

// Volt metal: a dark body, a key light from the upper left, a diagonal band
// of reflected light that slides across each face as the bolt turns, and a
// cyan rim.
const BOLT_FRAG = `
precision mediump float;
varying vec3 v_n;
varying vec3 v_p;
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
  vec3 volt = vec3(0.68, 1.0, 0.26);
  vec3 col = volt * (0.14 + 0.6 * diff)
    + vec3(0.9, 1.0, 0.7) * sky * 0.6
    + vec3(1.0) * spec * 0.9
    + vec3(0.16, 0.86, 0.96) * rim * 0.75;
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

export function BoltOrbit({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();

  useEffect(() => {
    const el = canvas.current;
    if (!el || reduce) return;
    if (!window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) return;
    const gl = el.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "low-power" });
    if (!gl) return;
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
    const bolt = program(BOLT_VERT, BOLT_FRAG);
    const node = program(NODE_VERT, NODE_FRAG);
    if (!bolt || !node) return;

    const mesh = boltMesh();
    const meshBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    const nodePos = new Float32Array(NODES.length * 3);
    const nodeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nodePos, gl.DYNAMIC_DRAW);

    const bPos = gl.getAttribLocation(bolt, "a_pos");
    const bNrm = gl.getAttribLocation(bolt, "a_nrm");
    const nPos = gl.getAttribLocation(node, "a_pos");
    const uni = (prog: WebGLProgram, name: string) => gl.getUniformLocation(prog, name);
    const bAspect = uni(bolt, "u_aspect"), bRot = uni(bolt, "u_rot"), bScale = uni(bolt, "u_scale");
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
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;

      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Bolt: opaque, writes depth so nodes can pass behind it.
      gl.useProgram(bolt);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
      gl.enableVertexAttribArray(bPos);
      gl.enableVertexAttribArray(bNrm);
      gl.vertexAttribPointer(bPos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(bNrm, 3, gl.FLOAT, false, 24, 12);
      gl.uniform1f(bAspect, aspect);
      const yaw = (1 - built) * -2.4 + (0.5 - c) * 2.6 + Math.sin(t * 0.5) * 0.22 + mx * 0.7 - 0.2;
      gl.uniform2f(bRot, 0.12 + my * 0.35, yaw);
      gl.uniform1f(bScale, 0.6 + 0.4 * built);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 6);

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
      gl.disableVertexAttribArray(bNrm);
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
      if (flat.current) flat.current.style.opacity = "0";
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
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [reduce]);

  return (
    <div aria-hidden className={cn("pointer-events-none relative", className)}>
      {/* Volt light pooled behind the object. */}
      <div className="absolute left-1/2 top-1/2 h-[70%] w-[min(34rem,80%)] -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,hsl(var(--primary)/0.16),hsl(var(--aurora-3)/0.06)_55%,transparent)]" />
      {/* Flat bolt: shown until (and wherever) the 3D one doesn't run. */}
      <div ref={flat} className="absolute inset-0 flex items-center justify-center transition-opacity duration-700">
        <Zap
          className="h-28 w-28 text-primary [filter:drop-shadow(0_0_28px_hsl(var(--primary)/0.6))]"
          fill="currentColor"
          strokeWidth={1.5}
        />
      </div>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-700" />
    </div>
  );
}
