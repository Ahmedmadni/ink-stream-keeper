import type { recognitionInput } from "./handwriting";
type Input=ReturnType<typeof recognitionInput>;

/** Preview the exact points sent to the recognizer, including split visible
 * runs. Do not reuse the decorative pressure outline or fabricate times. */
export function recognitionPreview(input:Input) {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  let points=0,timed=0;
  const paths=input.strokes.map(stroke=>{
    if(stroke.times?.length===stroke.points.length)timed++;
    const coords=stroke.points.map(([x,y])=>{
      const py=y*input.aspect;
      if(!Number.isFinite(x)||!Number.isFinite(py))throw Error("Invalid preview point");
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,py);bottom=Math.max(bottom,py);points++;
      return [x,py] as const;
    });
    return coords;
  });
  if(!points)throw Error("Empty preview");
  const margin=Math.max(6,Math.max(right-left,bottom-top)*.04);
  const width=Math.max(1,right-left)+2*margin,height=Math.max(1,bottom-top)+2*margin;
  return {paths,viewBox:[left-margin,top-margin,width,height].join(" "),points,strokes:paths.length,timed,strokeWidth:Math.max(1,Math.max(width,height)/180)};
}

/** Preserve the engine order, strip only blank/invalid/exact duplicates.
 * Never silently normalize Arabic letters, numbers or diacritics. */
export function reviewCandidates(input:unknown):string[] {
  if(!Array.isArray(input))throw Error("لم تصل نتيجة صالحة من محرك التعرف.");
  return [...new Set(input.filter((v):v is string=>typeof v==="string"&&!!v.trim()&&v.length<=5000))].slice(0,5);
}
export function hasReviewedEdits(text:string,selectedCandidate:string|null) {
  return selectedCandidate!==null&&text!==selectedCandidate;
}
