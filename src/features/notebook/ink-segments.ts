import type { InkStroke } from "./model";
import {pressureWidthFactor} from "./pen-calibration";

type Point = [number, number];
export type InkRange = [number, number];
export type Center = { x: number; y: number; r: number; t: number };
type Segment = { a: Center; b: Center; c?: Center };
const EPS = 1e-8;
const lerp = (a: Center, b: Center, t: number): Center => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
  r: a.r + (b.r - a.r) * t, t: a.t + (b.t - a.t) * t,
});
const midpoint = (a: Center, b: Center) => lerp(a, b, .5);
const f = (n: number) => Math.round(n * 1000) / 1000;
const xy = (p: Center) => `${f(p.x)} ${f(p.y)}`;
export const inkPoints = (stroke: InkStroke) => stroke.controlPoints ?? stroke.points;
export const inkKnots = (stroke: InkStroke): number[] => stroke.controlKnots ??
  inkPoints(stroke).map((_, i, points) => i / Math.max(1, points.length - 1));
export function inkWorldPoint(stroke: InkStroke, index: number): Point {
  const p = inkPoints(stroke)[index], offset = stroke.offset ?? [0, 0];
  return [p[0] + offset[0], p[1] + offset[1]];
}
export function inkWorldPoints(stroke: InkStroke): Point[] {
  return inkPoints(stroke).map((_, i) => inkWorldPoint(stroke, i));
}

/** Pressure is interpolated from retained real samples at a curve parameter.
 * New control nodes are editing geometry; they never acquire capture times. */
function pressureAt(stroke: InkStroke, t: number): number {
  if (!stroke.pressures) return 1;
  const x = t * (stroke.pressures.length - 1), i = Math.floor(x), u = x - i;
  return stroke.pressures[i] * (1 - u) + stroke.pressures[Math.min(i + 1, stroke.pressures.length - 1)] * u;
}

// Cuts refer to the original rendered segment parameters, not resampled point
// indices or screen pixels. Raw captured points, pressure and time stay intact.
function segments(stroke: InkStroke, aspect: number): Segment[] {
  const count = inkPoints(stroke).length, knots = inkKnots(stroke);
  const p = inkWorldPoints(stroke).map(([x, y], i): Center => ({ x, y: y * aspect, t: knots[i],
    r: stroke.width * (stroke.pressures && stroke.tool === "pen" ? pressureWidthFactor(
      stroke.controlKnots ? pressureAt(stroke, knots[i]) : stroke.pressures[i], stroke.pressureResponse ?? 1) : 1) / 2 }));
  if (count < 2) return [{ a: p[0], b: p[0] }];
  // A stationary mark accumulates disks. Smoothing its pressure as a curve
  // can shrink a previously painted disk when the user relaxes pressure.
  if (stroke.smoothing === false || count < 3 || p.every(point=>point.x===p[0].x&&point.y===p[0].y))
    return p.slice(1).map((b, i) => ({ a: p[i], b }));
  let a = p[0]; const result: Segment[] = [];
  for (let i = 1; i < count - 1; i++) {
    const b = { ...midpoint(p[i], p[i + 1]), t: knots[i] };
    result.push({ a, c: p[i], b }); a = b;
  }
  result.push({ a, b: p[count - 1] });
  return result;
}
function evaluate(s: Segment, t: number): Center {
  const p = s.c ? lerp(lerp(s.a, s.c, t), lerp(s.c, s.b, t), t) : lerp(s.a, s.b, t);
  return { ...p, t: s.a.t + (s.b.t - s.a.t) * t };
}
const cache = new WeakMap<InkStroke["points"], { pressures: InkStroke["pressures"]; width: number;
  pressureResponse: InkStroke["pressureResponse"];
  smoothing: boolean | undefined; tool: InkStroke["tool"]; aspect: number; segments: Segment[]; samples: Center[];
  dx: number; dy: number;
  knots: InkStroke["controlKnots"];
  bounds: { left: number; right: number; top: number; bottom: number } }>();
function geometry(stroke: InkStroke, aspect: number) {
  const key = stroke.controlPoints ?? stroke.points, [dx, dy] = stroke.offset ?? [0, 0];
  const old = cache.get(key);
  if (old && old.pressures === stroke.pressures && old.pressureResponse === stroke.pressureResponse && old.width === stroke.width && old.smoothing === stroke.smoothing &&
      old.tool === stroke.tool && old.aspect === aspect && old.dx === dx && old.dy === dy && old.knots === stroke.controlKnots) return old;
  const curves = segments(stroke, aspect), samples = [curves[0].a];
  const pressured = !!stroke.pressures && stroke.tool === "pen";
  for (const curve of curves) {
    if (!curve.c) { if (curve.a !== curve.b) samples.push(curve.b); continue; }
    // Pressure outlines retain their existing quarter-curve vertices exactly.
    // Plain SVG quadratics are sampled adaptively for hit testing only; their
    // visible paths below are clipped as exact quadratic curves.
    const bend = Math.hypot(curve.a.x - 2 * curve.c.x + curve.b.x, curve.a.y - 2 * curve.c.y + curve.b.y);
    const budget = Math.max(4, Math.min(64, Math.floor(16384 / curves.length)));
    const steps = pressured ? 4 : Math.min(budget, Math.max(2, Math.ceil(Math.sqrt(bend / .4))));
    for (let step = 1; step <= steps; step++) samples.push(evaluate(curve, step / steps));
  }
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const [x, y] of inkWorldPoints(stroke)) {
    bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, y * aspect); bounds.bottom = Math.max(bounds.bottom, y * aspect);
  }
  const value = { pressures: stroke.pressures, pressureResponse: stroke.pressureResponse, width: stroke.width, smoothing: stroke.smoothing, tool: stroke.tool,
    aspect, segments: curves, samples, bounds, dx, dy, knots: stroke.controlKnots };
  cache.set(key, value); return value;
}
export function visibleRanges(stroke: InkStroke): InkRange[] {
  const knots = stroke.controlKnots;
  const lo = Math.max(stroke.span?.[0] ?? 0, knots?.[0] ?? 0);
  const hi = Math.min(stroke.span?.[1] ?? 1, knots?.[knots.length - 1] ?? 1);
  const ranges: InkRange[] = []; let start = lo;
  for (const [a, b] of stroke.cuts ?? []) {
    if (b <= lo) continue; if (a >= hi) break;
    if (a > start + EPS) ranges.push([start, Math.min(a, hi)]);
    start = Math.max(start, Math.min(b, hi));
  }
  if (start < hi - EPS) ranges.push([start, hi]);
  return ranges;
}
export function visibleInkRuns(stroke: InkStroke, aspect = 1): Center[][] {
  const samples = geometry(stroke, aspect).samples;
  if (!stroke.cuts?.length && !stroke.span) return [samples];
  if (samples.length === 1) return visibleRanges(stroke).length ? [samples] : [];
  const runs: Center[][] = [];
  for (const [start, end] of visibleRanges(stroke)) {
    const run: Center[] = [];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i];
      const lo = Math.max(start, a.t), hi = Math.min(end, b.t);
      if (hi - lo <= EPS) continue;
      if (!run.length) run.push(lerp(a, b, (lo - a.t) / (b.t - a.t)));
      run.push(lerp(a, b, (hi - a.t) / (b.t - a.t)));
    }
    if (run.length) runs.push(run);
  }
  return runs;
}
/** Centerline bounds, including exact extrema of visible SVG quadratics. */
export function visibleInkBounds(stroke: InkStroke, aspect = 1): { x: number; y: number; width: number; height: number } | null {
  const points: Center[] = [];
  if (stroke.pressures && stroke.tool === "pen") points.push(...visibleInkRuns(stroke, aspect).flat());
  else {
    const curves = geometry(stroke, aspect).segments;
    if (inkPoints(stroke).length === 1 && visibleRanges(stroke).length) points.push(curves[0].a);
    for (const [start, end] of visibleRanges(stroke)) for (const curve of curves) {
      const lo = Math.max(start, curve.a.t), hi = Math.min(end, curve.b.t);
      if (hi - lo <= EPS) continue;
      const u = (lo - curve.a.t) / (curve.b.t - curve.a.t), v = (hi - curve.a.t) / (curve.b.t - curve.a.t);
      points.push(evaluate(curve, u), evaluate(curve, v));
      if (curve.c) for (const axis of ["x", "y"] as const) {
        const denominator = curve.a[axis] - 2 * curve.c[axis] + curve.b[axis];
        if (Math.abs(denominator) <= EPS) continue;
        const t = (curve.a[axis] - curve.c[axis]) / denominator;
        if (t > u && t < v) points.push(evaluate(curve, t));
      }
    }
  }
  if (!points.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of points) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y / aspect); bottom = Math.max(bottom, p.y / aspect); }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
export function cutInkPath(stroke: InkStroke, aspect = 1): string {
  const curves = geometry(stroke, aspect).segments, paths: string[] = [];
  for (const [start, end] of visibleRanges(stroke)) {
    let path = "";
    for (const curve of curves) {
      const lo = Math.max(start, curve.a.t), hi = Math.min(end, curve.b.t);
      if (hi - lo <= EPS) continue;
      const u = (lo - curve.a.t) / (curve.b.t - curve.a.t), v = (hi - curve.a.t) / (curve.b.t - curve.a.t);
      const a = evaluate(curve, u), b = evaluate(curve, v);
      if (!path) path = "M " + xy(a);
      if (curve.c) {
        const control = { ...a,
          x: a.x + (v - u) * ((1 - u) * (curve.c.x - curve.a.x) + u * (curve.b.x - curve.c.x)),
          y: a.y + (v - u) * ((1 - u) * (curve.c.y - curve.a.y) + u * (curve.b.y - curve.c.y)) };
        path += " Q " + xy(control) + " " + xy(b);
      } else path += " L " + xy(b);
    }
    if (path) paths.push(path);
  }
  return paths.join(" ");
}
export function inkOutline(centers: Center[]): string {
  if (!centers.length) return "";
  // Coincident samples are valid: a stationary pen can change pressure and
  // edited vertices can collapse. Merge only this paint copy, keeping the
  // largest visible disk; never rewrite capture or cut-parameter samples.
  const distinct:Center[]=[];
  for(const p of centers){
    const last=distinct[distinct.length-1];
    if(last&&last.x===p.x&&last.y===p.y){if(p.r>last.r)distinct[distinct.length-1]={...last,r:p.r};}
    else distinct.push(p);
  }
  centers=distinct;
  if (centers.length === 1) {
    const { x, y, r } = centers[0];
    return `M ${f(x - r)} ${f(y)} a ${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0 a ${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0`;
  }
  const left: Point[] = [], right: Point[] = [];
  centers.forEach((p, i) => {
    const before = centers[Math.max(0, i - 1)], after = centers[Math.min(centers.length - 1, i + 1)];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const nx = -(after.y - before.y) / length, ny = (after.x - before.x) / length;
    left.push([p.x + nx * p.r, p.y + ny * p.r]); right.push([p.x - nx * p.r, p.y - ny * p.r]);
  });
  const str = ([x, y]: Point) => `${f(x)} ${f(y)}`;
  const first = centers[0], last = centers[centers.length - 1];
  // SVG y grows downward: sweep 0 follows the outside of each round cap.
  // Sweep 1 folds inward and leaves a semicircular notch at the tip.
  return `M ${left.map(str).join(" L ")} A ${f(last.r)} ${f(last.r)} 0 0 0 ${str(right[right.length - 1])} L ${right.reverse().map(str).join(" L ")} A ${f(first.r)} ${f(first.r)} 0 0 0 ${str(left[0])} Z`;
}

/** Intersect a linearly tapered ink segment with a swept circular eraser.
 * Work in physical sheet coordinates. The closest point on the eraser
 * sweep is piecewise either an endpoint or its interior projection. */
export function inkContactRange(p:Center,q:Center,a:Point,b:Point,radius:number):InkRange|null{
  const dx=q.x-p.x,dy=q.y-p.y,vx=b[0]-a[0],vy=b[1]-a[1],length2=vx*vx+vy*vy;
  const r=radius+p.r,dr=q.r-p.r;
  const ox=p.x-a[0],oy=p.y-a[1];
  const u=length2>EPS?(ox*vx+oy*vy)/length2:0;
  const du=length2>EPS?(dx*vx+dy*vy)/length2:0;
  const breaks=[0,1];
  if(du!==0)for(const edge of [0,1]){
    const t=(edge-u)/du;
    if(t>0&&t<1)breaks.push(t);
  }
  breaks.sort((x,y)=>x-y);
  const hits:InkRange[]=[];
  for(let i=1;i<breaks.length;i++){
    const lo=breaks[i-1],hi=breaks[i],mid=(lo+hi)/2;
    const projection=u+du*mid;
    let x=ox,y=oy,sx=dx,sy=dy;
    if(length2>EPS&&projection>=1){x-=vx;y-=vy;}
    else if(length2>EPS&&projection>0){x-=u*vx;y-=u*vy;sx-=du*vx;sy-=du*vy;}
    const A=sx*sx+sy*sy-dr*dr,B=2*(x*sx+y*sy-r*dr),C=x*x+y*y-r*r;
    const roots=[lo,hi];
    const add=(t:number)=>{if(Number.isFinite(t)&&t>lo&&t<hi)roots.push(t);};
    if(Math.abs(A)<=1e-12*Math.max(1,Math.abs(B),Math.abs(C))){
      if(B!==0)add(-C/B);
    }else{
      const disc=B*B-4*A*C;
      if(disc>=0){
        const stable=-.5*(B+(B>=0?1:-1)*Math.sqrt(disc));
        if(stable===0)add(-B/(2*A));
        else{add(stable/A);add(C/stable);}
      }
    }
    roots.sort((x,y)=>x-y);
    // Evaluate using geometric distances (avoids cancellation near roots).
    const gap=(t:number)=>Math.hypot(x+sx*t,y+sy*t)-(r+dr*t);
    for(let k=0;k<roots.length;k++){
      const t=roots[k];
      if(gap(t)<=1e-9)hits.push([t,t]); // Tangency is a valid selection.
      if(k&&gap((roots[k-1]+t)/2)<=0)hits.push([roots[k-1],t]);
    }
  }
  // Distance to a convex segment minus a linear nonnegative radius is convex;
  // the union of contacts is therefore a single interval.
  return hits.length?[Math.min(...hits.map(v=>v[0])),Math.max(...hits.map(v=>v[1]))]:null;
}
function mergeRanges(ranges: InkRange[]): InkRange[] {
  const merged: InkRange[] = [];
  for (const [rawLo, rawHi] of ranges.sort((a, b) => a[0] - b[0])) {
    const lo = Math.max(0, rawLo), hi = Math.min(1, rawHi);
    if (hi - lo <= EPS) continue;
    const last = merged[merged.length - 1];
    if (last && lo <= last[1] + EPS) last[1] = Math.max(last[1], hi);
    else merged.push([lo, hi]);
  }
  return merged;
}
/** Segment eraser: trims full-width sections of a path, not pixels or white
 * paint. One original stroke retains one identity and immutable capture data. */
export function eraseInkSegments(strokes: InkStroke[], from: Point, to: Point, radius: number, aspect = 1): InkStroke[] {
  if (![...from, ...to, radius, aspect].every(Number.isFinite) || radius <= 0 || aspect <= 0)
    throw new Error("أبعاد الممحاة غير صالحة.");
  const a: Point = [from[0], from[1] * aspect], b: Point = [to[0], to[1] * aspect];
  let changed = false;
  const next = strokes.flatMap((stroke): InkStroke[] => {
    const bounds = geometry(stroke, aspect).bounds, padding = radius + stroke.width / 2;
    if (Math.max(a[0], b[0]) + padding < bounds.left || Math.min(a[0], b[0]) - padding > bounds.right ||
        Math.max(a[1], b[1]) + padding < bounds.top || Math.min(a[1], b[1]) - padding > bounds.bottom) return [stroke];
    const cuts: InkRange[] = [];
    for (const run of visibleInkRuns(stroke, aspect)) {
      if (run.length === 1) {
        if (inkContactRange(run[0], run[0], a, b, radius)) cuts.push([0, 1]);
        continue;
      }
      for (let i = 1; i < run.length; i++) {
        const p = run[i - 1], q = run[i];
        const cut = inkContactRange(p, q, a, b, radius);
        if (cut && cut[1] - cut[0] > EPS) cuts.push([p.t + (q.t - p.t) * cut[0], p.t + (q.t - p.t) * cut[1]]);
      }
    }
    if (!cuts.length) return [stroke];
    const merged = mergeRanges([...(stroke.cuts ?? []), ...cuts]);
    if (merged.length > 128) throw new Error("لم تُحفظ حركة الممحاة: تجاوز المسار حد 128 مقطعًا ممسوحًا. استخدم ممحاة المسار الكامل أو تراجع عن بعض المسح.");
    changed = true;
    if (!visibleRanges({ ...stroke, cuts: merged }).length) return [];
    return [{ ...stroke, cuts: merged }];
  });
  return changed ? next : strokes;
}
