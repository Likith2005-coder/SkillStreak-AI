/**
 * The SkillStreak mark: single source of truth for its geometry.
 *
 * "The Trace": one continuous path that climbs a 24-unit grid in three rows,
 * turning through 45° chamfers, and stops short of a detached node. The path
 * is the streak (unbroken, always rising), its three rows are the levels you
 * climb, and the node it is heading for is today's lesson, the live point.
 * Read as a whole it is the S of SkillStreak.
 *
 * Construction: rows at y = 5, 12, 19; columns at x = 6 and 18; every bend is
 * a 3-unit chamfer; stroke 3.6; node r = 2.1 on the top row. Nothing here is
 * React: the favicon, the SVG component, the intro and the WebGL hero all
 * read these numbers.
 */

export type Pt = [number, number];

export const MARK_SIZE = 24;
export const MARK_STROKE = 3.6;

/** Centreline, from the tail (bottom left) to the head (top row). */
export const MARK_POINTS: Pt[] = [
  [4.2, 19],
  [15, 19],
  [18, 16],
  [18, 15],
  [15, 12],
  [9, 12],
  [6, 9],
  [6, 8],
  [9, 5],
  [13.2, 5],
];

/** The node the path is heading for. */
export const MARK_NODE = { cx: 17.7, cy: 5, r: 2.1 } as const;

/** Construction lines the centreline is built on. */
export const MARK_ROWS = [5, 12, 19];
export const MARK_COLS = [6, 12, 18];

const toPath = (pts: Pt[], close = false) =>
  pts.map(([x, y], i) => `${i ? "L" : "M"}${+x.toFixed(3)} ${+y.toFixed(3)}`).join(" ") + (close ? " Z" : "");

/** Centreline as an SVG path: stroke it at MARK_STROKE with butt caps and miter joins. */
export const MARK_PATH = toPath(MARK_POINTS);

/** Offsets a polyline to both sides with miter joins (butt ends). */
export function offsetPolyline(pts: Pt[], half: number): { left: Pt[]; right: Pt[] } {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const dir = (a: Pt, b: Pt): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  for (let i = 0; i < pts.length; i++) {
    const d0 = i > 0 ? dir(pts[i - 1], pts[i]) : dir(pts[0], pts[1]);
    const d1 = i < pts.length - 1 ? dir(pts[i], pts[i + 1]) : d0;
    // Miter direction: the bisector of the two edge normals.
    let nx = -(d0[1] + d1[1]);
    let ny = d0[0] + d1[0];
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const k = half / Math.max(0.2, nx * -d0[1] + ny * d0[0]);
    left.push([pts[i][0] + nx * k, pts[i][1] + ny * k]);
    right.push([pts[i][0] - nx * k, pts[i][1] - ny * k]);
  }
  return { left, right };
}

/** The first `fraction` (0..1, by length) of a polyline. */
export function truncatePolyline(pts: Pt[], fraction: number): Pt[] {
  if (fraction >= 1) return pts;
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let left = lens.reduce((a, b) => a + b, 0) * Math.max(0, fraction);
  const out: Pt[] = [pts[0]];
  for (let i = 0; i < lens.length; i++) {
    if (left >= lens[i]) {
      out.push(pts[i + 1]);
      left -= lens[i];
    } else {
      const t = left / lens[i];
      if (t > 1e-4) out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
      break;
    }
  }
  return out;
}

/** `count` points spaced evenly along a polyline, ends included. */
export function pointsAlong(pts: Pt[], count: number): Pt[] {
  return Array.from({ length: count }, (_, i) => {
    const cut = truncatePolyline(pts, i / (count - 1));
    return cut[cut.length - 1];
  });
}

const { left: L, right: R } = offsetPolyline(MARK_POINTS, MARK_STROKE / 2);

/** The stroked path as a closed outline polygon (for fills and blueprint outlines). */
export const MARK_OUTLINE: Pt[] = [...L, ...R.slice().reverse()];
export const MARK_OUTLINE_PATH = toPath(MARK_OUTLINE, true);

/**
 * Nine waypoints, one per domain: eight evenly spaced along the path and the
 * node itself as the ninth.
 */
export const MARK_WAYPOINTS: Pt[] = [...pointsAlong(MARK_POINTS, 8), [MARK_NODE.cx, MARK_NODE.cy]];
