import {readFileSync} from "node:fs";
import {scoreRecognition,type RecognitionTrial} from "../src/features/notebook/handwriting-evaluation";
import prompts from "../docs/qa/arabic-handwriting-prompts.json";

// A run is a single device/writer/condition. Every prompt must be attempted;
// record no recognition as [] rather than silently omitting failed trials.
const file=process.argv[2];
if(!file)throw Error("Usage: bun scripts/score-arabic-handwriting.ts results.json");
const input:unknown=JSON.parse(readFileSync(file,"utf8"));
if(!Array.isArray(input)||input.length!==prompts.length)throw Error("Every prompt requires exactly one result");
const byId=new Map<string,string[]>();
const ids=new Set(prompts.map(p=>p.id));
for(const row of input){
 if(!row||typeof row!=="object"||Object.keys(row).length!==2||typeof row.id!=="string"||!ids.has(row.id)||byId.has(row.id)||
  !Array.isArray(row.candidates)||row.candidates.length>5||!row.candidates.every((value:unknown)=>typeof value==="string"))throw Error("Invalid or duplicate result");
 byId.set(row.id,row.candidates);
}
const groups=new Map<string,RecognitionTrial[]>();
const trials=prompts.map(prompt=>{
 const trial={reference:prompt.reference,candidates:byId.get(prompt.id)!};
 const group=groups.get(prompt.category)??[];group.push(trial);groups.set(prompt.category,group);
 return trial;
});
console.log(JSON.stringify({overall:scoreRecognition(trials),categories:Object.fromEntries([...groups].map(([name,items])=>[name,scoreRecognition(items)]))},null,2));
