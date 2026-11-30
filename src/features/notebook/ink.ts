import { inkPath, type InkStroke, type NotebookPage } from "./model";
import { cutInkPath, inkOutline, visibleInkRuns, visibleInkBounds, inkWorldPoints } from "./ink-segments";

export type Point = [number, number];
export type ShapeTool = "line" | "rectangle" | "ellipse" | "arrow";
export function shapePoints(from: Point, to: Point, tool: ShapeTool, aspect = 1): Point[] {
  if (tool === "line") return [from, to];
  if (tool === "rectangle") return [from, [to[0], from[1]], to, [from[0], to[1]], from];
  if (tool === "ellipse") {
    const cx = (from[0] + to[0]) / 2, cy = (from[1] + to[1]) / 2;
    return Array.from({ length: 49 }, (_, i) => [cx + (to[0] - from[0]) / 2 * Math.cos(i * Math.PI / 24),
      cy + (to[1] - from[1]) / 2 * Math.sin(i * Math.PI / 24)] as Point);
  }
  const angle = Math.atan2((to[1] - from[1]) * aspect, to[0] - from[0]);
  const length = Math.min(35, Math.hypot(to[0] - from[0], (to[1] - from[1]) * aspect) / 3);
  const tip = (delta: number): Point => [to[0] - length * Math.cos(angle + delta), to[1] - length * Math.sin(angle + delta) / aspect];
  return [from, to, tip(-.55), to, tip(.55)].map(([x, y]) => [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(1000, y))] as Point);
}
export type InkBounds = { x: number; y: number; width: number; height: number };

/** Widths are in page-width units. Convert y before constructing paths so pen
 * tips stay circular on portrait, landscape and square paper. Never rewrite
 * captured points when smoothing or applying pressure. */
export function inkShape(stroke: InkStroke, aspect = 1): { d: string; fill: boolean } {
  if (stroke.pressures && stroke.tool === "pen")
    return { d: visibleInkRuns(stroke, aspect).map(inkOutline).join(" "), fill: true };
  return { d: stroke.cuts?.length || stroke.span ? cutInkPath(stroke, aspect)
    : inkPath(inkWorldPoints(stroke).map(([x, y]) => [x, y * aspect]), stroke.smoothing ?? true), fill: false };
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point[0] - start[0] - t * dx, point[1] - start[1] - t * dy);
}

/** Swept eraser, including between sparse pointer events. */
export function hitStroke(stroke: InkStroke, from: Point, to: Point, radius: number, aspect = 1): boolean {
  const a: Point = [from[0], from[1] * aspect], b: Point = [to[0], to[1] * aspect];
  for (const points of visibleInkRuns(stroke, aspect)) for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)], next = points[i];
    const c: Point = [prev.x, prev.y], d: Point = [next.x, next.y];
    const limit = radius + Math.max(prev.r, next.r);
    if (Math.min(distanceToSegment(c, a, b), distanceToSegment(d, a, b),
      distanceToSegment(a, c, d), distanceToSegment(b, c, d)) <= limit) return true;
    // Intersecting segments can have all endpoints outside the brush radius.
    const cross = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
  }
  return false;
}

export function inkBounds(strokes: InkStroke[], aspect = 1): InkBounds | null {
  if (!strokes.length) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const stroke of strokes) {
    if (stroke.cuts?.length || stroke.span || stroke.controlPoints) {
      const b = visibleInkBounds(stroke, aspect);
      if (b) { left = Math.min(left, b.x); top = Math.min(top, b.y); right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height); }
    } else for (const [x, y] of inkWorldPoints(stroke)) {
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  return right < left ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

export function moveInk(strokes: InkStroke[], ids: Set<string>, dx: number, dy: number, aspect = 1): InkStroke[] {
  const selected = strokes.filter((s) => ids.has(s.id));
  const bounds = inkBounds(selected, aspect);
  if (!bounds) return strokes;
  dx = Math.max(-bounds.x, Math.min(1000 - bounds.x - bounds.width, dx));
  dy = Math.max(-bounds.y, Math.min(1000 - bounds.y - bounds.height, dy));
  for (const s of selected) {
    const [x, y] = s.offset ?? [0, 0];
    dx = Math.max(-10000 - x, Math.min(10000 - x, dx));
    dy = Math.max(-10000 - y, Math.min(10000 - y, dy));
    for (const [px, py] of inkWorldPoints(s)) {
      dx = Math.max(-10000 - px, Math.min(10000 - px, dx));
      dy = Math.max(-10000 - py, Math.min(10000 - py, dy));
    }
  }
  if (dx === 0 && dy === 0) return strokes;
  return strokes.map((s) => ids.has(s.id) ? { ...s, offset: [(s.offset?.[0] ?? 0) + dx, (s.offset?.[1] ?? 0) + dy] as Point } : s);
}

type Marks = Pick<NotebookPage, "strokes" | "stickers">;
type Change = { pageId: string; before: Marks; after: Marks; refs: Map<object,number> };
export const INK_HISTORY_ESTIMATED_BUDGET = 12 * 1024 * 1024;
const CHANGE_COST=256;
/** Conservative accounting weights, not JS heap measurements. Shared immutable
 * sample arrays count once across all retained changes, including redo. */
function historyRefs(before:Marks,after:Marks):Map<object,number>{
  const refs=new Map<object,number>();
  const add=(object:object|undefined,bytes:number)=>{
    if(object&&!refs.has(object))refs.set(object,bytes);
  };
  for(const marks of [before,after]){
    add(marks.strokes,64+8*marks.strokes.length);
    add(marks.stickers,64+8*marks.stickers.length);
    for(const s of marks.strokes){
      add(s,384);
      add(s.points,64+48*s.points.length);
      add(s.controlPoints,64+48*(s.controlPoints?.length??0));
      add(s.pressures,64+8*(s.pressures?.length??0));
      add(s.times,64+8*(s.times?.length??0));
      add(s.controlKnots,64+8*(s.controlKnots?.length??0));
      add(s.cuts,64+48*(s.cuts?.length??0));
      add(s.span,64);add(s.offset,64);
    }
    for(const sticker of marks.stickers)add(sticker,256);
  }
  // Account for references held by each change's accounting map too.
  return refs;
}
/** In-memory visual history, bounded by count and estimated retained data.
 * Text remains under Tiptap's undo; no notebook content is removed by eviction. */
export class InkHistory {
  private past: Change[] = [];
  private future: Change[] = [];
  private retained=new Map<object,{count:number;bytes:number}>();
  private estimated=0;
  constructor(private readonly budget=INK_HISTORY_ESTIMATED_BUDGET){
    if(!Number.isSafeInteger(budget)||budget<0)throw Error("Invalid history budget");
  }
  private retain(change:Change){
    this.estimated+=CHANGE_COST+change.refs.size*48;
    for(const [object,bytes] of change.refs){
      const prior=this.retained.get(object);
      if(prior)prior.count++;
      else{this.retained.set(object,{count:1,bytes});this.estimated+=bytes+64;}
    }
  }
  private release(change:Change){
    this.estimated-=CHANGE_COST+change.refs.size*48;
    for(const object of change.refs.keys()){
      const prior=this.retained.get(object)!;
      if(--prior.count===0){this.retained.delete(object);this.estimated-=prior.bytes+64;}
    }
  }
  clear(){this.past=[];this.future=[];this.retained.clear();this.estimated=0;}
  stats(){return {undo:this.past.length,redo:this.future.length,estimatedBytes:this.estimated,budget:this.budget};}
  forgetPage(pageId:string){
    const keep=(change:Change)=>{if(change.pageId!==pageId)return true;this.release(change);return false;};
    this.past=this.past.filter(keep);this.future=this.future.filter(keep);
  }
  record(pageId: string, before: Marks, after: Marks) {
    if (before.strokes === after.strokes && before.stickers === after.stickers) return;
    for(const change of this.future)this.release(change);
    this.future=[];
    const change={pageId,before:{strokes:before.strokes,stickers:before.stickers},after:{strokes:after.strokes,stickers:after.stickers},refs:historyRefs(before,after)};
    this.past.push(change);this.retain(change);
    while(this.past.length>48||this.estimated>this.budget){
      const oldest=this.past.shift();if(!oldest)break;this.release(oldest);
    }
  }
  canUndo(pageId: string) { return this.past.some((c) => c.pageId === pageId); }
  canRedo(pageId: string) { return this.future.some((c) => c.pageId === pageId); }
  undo(pageId: string): Marks | null {
    let i = this.past.length - 1;
    while (i >= 0 && this.past[i].pageId !== pageId) i--;
    if (i < 0) return null;
    const [change] = this.past.splice(i, 1); this.future.push(change); return change.before;
  }
  redo(pageId: string): Marks | null {
    let i = this.future.length - 1;
    while (i >= 0 && this.future[i].pageId !== pageId) i--;
    if (i < 0) return null;
    const [change] = this.future.splice(i, 1); this.past.push(change); return change.after;
  }
}
