/** Offline evaluation of known, consented test phrases, never live notes.
 * Strict NFC canonical equivalence only: no removal of marks, digit conversion,
 * spelling correction or whitespace normalization in CER/exact match. */
export const MAX_EVALUATION_CODE_POINTS=512;
function checked(value:string):string{
 if(typeof value!=="string"||Array.from(value).length>MAX_EVALUATION_CODE_POINTS)throw Error("Invalid evaluation text");
 return value.normalize("NFC");
}
export function editDistance<T>(reference:readonly T[],actual:readonly T[]):number{
 let previous=Array.from({length:actual.length+1},(_,i)=>i);
 for(let i=1;i<=reference.length;i++){
  const current=[i];
  for(let j=1;j<=actual.length;j++)current[j]=Math.min(current[j-1]+1,previous[j]+1,previous[j-1]+Number(reference[i-1]!==actual[j-1]));
  previous=current;
 }
 return previous[actual.length];
}
const words=(value:string)=>value.trim().split(/\s+/u).filter(Boolean);
export type RecognitionTrial={reference:string;candidates:readonly string[]};
export function scoreRecognition(trials:readonly RecognitionTrial[]){
 if(!trials.length||trials.length>10000)throw Error("Invalid trial count");
 let chars=0,charErrors=0,wordCount=0,wordErrors=0,top1=0,top5=0,noResult=0;
 for(const trial of trials){
  const reference=checked(trial.reference);
  if(!reference.trim())throw Error("Empty reference");
  if(!Array.isArray(trial.candidates)||trial.candidates.length>5)throw Error("Invalid candidates");
  const candidates=trial.candidates.map(checked);
  const first=candidates[0]??"";
  if(!first.trim())noResult++;
  const refChars=Array.from(reference),refWords=words(reference);
  chars+=refChars.length;wordCount+=refWords.length;
  charErrors+=editDistance(refChars,Array.from(first));
  wordErrors+=editDistance(refWords,words(first));
  top1+=Number(first===reference);top5+=Number(candidates.includes(reference));
 }
 return {trials:trials.length,chars,charErrors,wordCount,wordErrors,top1,top5,noResult,
  cer:charErrors/chars,wer:wordErrors/wordCount,top1Accuracy:top1/trials.length,top5Accuracy:top5/trials.length};
}
