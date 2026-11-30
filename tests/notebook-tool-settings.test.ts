import {test,expect} from "bun:test";
import {readToolSettings,writeToolSettings,clearToolSettings,toolSettingsKey,type ToolSettings} from "../src/features/notebook/tool-settings";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
const value:ToolSettings={version:1,pen:{color:"#123456",width:7,brush:"pencil",smooth:true,stabilization:.55,pressureEnabled:true,sensitivity:.6},marker:{color:"#86efac",width:27},eraser:{width:16,kind:"segment"},penOnly:false};
const store=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};};
test("tool preferences are opt-in, account-scoped and removable without affecting other accounts",()=>{
 const s=store();expect(readToolSettings(s,a)).toBeNull();writeToolSettings(s,a,value);
 expect(readToolSettings(s,a)).toEqual(value);expect(readToolSettings(s,b)).toBeNull();
 writeToolSettings(s,b,{...value,penOnly:true});clearToolSettings(s,a);
 expect(readToolSettings(s,a)).toBeNull();expect(readToolSettings(s,b)?.penOnly).toBe(true);
});
test("invalid or corrupt settings never overwrite stored data; experimental opacity cannot be persisted",()=>{
 const s=store();writeToolSettings(s,a,value);const prior=s.getItem(toolSettingsKey(a));
 expect(()=>writeToolSettings(s,a,{...value,marker:{...value.marker,width:41}})).toThrow();
 expect(()=>writeToolSettings(s,a,{...value,opacityEnabled:true} as ToolSettings)).toThrow();
 expect(s.getItem(toolSettingsKey(a))).toBe(prior);s.setItem(toolSettingsKey(a),"{broken");
 expect(()=>writeToolSettings(s,a,value)).toThrow();expect(s.getItem(toolSettingsKey(a))).toBe("{broken");
});
