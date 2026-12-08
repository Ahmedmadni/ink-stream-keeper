import {describe,test,expect} from "bun:test";
import {recognitionPreview,reviewCandidates,hasReviewedEdits} from "../src/features/notebook/handwriting-review";
import {validateRecognitionPreContext,limitRecognitionPreContext} from "../src/features/notebook/handwriting";
describe("handwriting review safeguards",()=>{
 test("preserves visible coordinates and page aspect, including dot and timing",()=>{
   const input={aspect:2,lineHeight:100,strokes:[{points:[[10,20],[30,40]] as [number,number][],times:[1,2]},{points:[[50,60]] as [number,number][]}]};
   const before=JSON.stringify(input);const p=recognitionPreview(input);
   expect(p.paths).toEqual([[[10,40],[30,80]],[[50,120]]]);
   expect(p.points).toBe(3);expect(p.strokes).toBe(2);expect(p.timed).toBe(1);
   expect(JSON.stringify(input)).toBe(before);
 });
 test("keeps Arabic diacritics and numeral variants distinct, removes only exact duplicates",()=>{
   expect(reviewCandidates(["عَلَم","علم","عَلَم","١٢","12","",null,42," ".repeat(4),"z".repeat(5001)])).toEqual(["عَلَم","علم","١٢","12"]);
   expect(()=>reviewCandidates(null)).toThrow();
   expect(reviewCandidates(["1","2","3","4","5","6"])).toHaveLength(5);
 });
 test("limits pre-context to the trailing twenty Unicode characters",()=>{
   expect(limitRecognitionPreContext("ع".repeat(21))).toBe("ع".repeat(20));
   expect(limitRecognitionPreContext("😀".repeat(21))).toBe("😀".repeat(20));
   expect(limitRecognitionPreContext("نص سابق ")).toBe("نص سابق ");
 });
 test("validates optional Arabic pre-context by Unicode characters without trimming spaces",()=>{
   expect(validateRecognitionPreContext("")).toBe("");
   expect(validateRecognitionPreContext("الربح السابق ")).toBe("الربح السابق ");
   expect(validateRecognitionPreContext("ع".repeat(20))).toBe("ع".repeat(20));
   expect(validateRecognitionPreContext("😀".repeat(20))).toBe("😀".repeat(20));
   expect(()=>validateRecognitionPreContext("ع".repeat(21))).toThrow();
   expect(()=>validateRecognitionPreContext("نص\nجديد")).toThrow();
   for(const code of [0,31,127,128,133,159])expect(()=>validateRecognitionPreContext("نص"+String.fromCodePoint(code))).toThrow();
   expect(validateRecognitionPreContext("عَرَبِيّ ١٢٣")).toBe("عَرَبِيّ ١٢٣");
 });
 test("detects changed reviewed text without silently replacing it",()=>{
   expect(hasReviewedEdits("ضريبة","ضريبة")).toBe(false);
   expect(hasReviewedEdits("ضريبة القيمة","ضريبة")).toBe(true);
   expect(hasReviewedEdits("","ضريبة")).toBe(true);
   expect(hasReviewedEdits("",null)).toBe(false);
 });
});
