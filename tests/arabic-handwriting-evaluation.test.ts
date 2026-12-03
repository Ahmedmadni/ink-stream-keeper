import {expect,test} from "bun:test";
import {editDistance,scoreRecognition} from "../src/features/notebook/handwriting-evaluation";
test("strict Arabic scoring distinguishes dots, diacritics, digits and spaces",()=>{
 for(const [reference,actual] of [["ب","ت"],["عَ","ع"],["١","1"],["أ","ا"],["في الدفتر","فيالدفتر"]]){
  const result=scoreRecognition([{reference,candidates:[actual]}]);
  expect(result.charErrors).toBe(1);expect(result.top1).toBe(0);
 }
 expect(scoreRecognition([{reference:"أ",candidates:["ا\u0654"]}]).cer).toBe(0);
 expect(scoreRecognition([{reference:"قلم 😀",candidates:["قلم 😁"]}]).charErrors).toBe(1);
});
test("micro-averages include failures and preserve candidate order",()=>{
 const result=scoreRecognition([{reference:"قلم",candidates:["علم","قلم"]},{reference:"دفتر جديد",candidates:[]}]);
 expect(result).toEqual({trials:2,chars:12,charErrors:10,wordCount:3,wordErrors:3,top1:0,top5:1,noResult:1,cer:10/12,wer:1,top1Accuracy:0,top5Accuracy:.5});
});
test("edit distance handles empty output, insertions and substitutions",()=>{
 expect(editDistance(["أ"],["ب","ج","د"])).toBe(3);
 expect(editDistance([],["ن"])).toBe(1);
 expect(scoreRecognition([{reference:"أ",candidates:["أبج"]}]).cer).toBe(2);
});
test("reject invalid references, oversize input and more than five candidates",()=>{
 expect(()=>scoreRecognition([])).toThrow();
 expect(()=>scoreRecognition([{reference:" ",candidates:[]}])).toThrow();
 expect(()=>scoreRecognition([{reference:"ع".repeat(513),candidates:[]}])).toThrow();
 expect(()=>scoreRecognition([{reference:"ع",candidates:Array(6).fill("ع")}])).toThrow();
});
