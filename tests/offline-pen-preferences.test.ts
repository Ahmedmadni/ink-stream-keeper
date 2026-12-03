import {expect,test} from "bun:test";
import {defaultPenPreferences,loadPenPreferences,savePenPreferences,clearPenPreferences,OFFLINE_PEN_PREFERENCES_KEY} from "../src/features/offline-archive/pen-preferences";
function memory(){
 const values=new Map<string,string>();
 return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);},removeItem:(key:string)=>{values.delete(key);}};
}
test("explicit tool settings round trip without account or notebook data",()=>{
 const store=memory(),value=defaultPenPreferences();
 value.pen={color:"#123456",width:8};value.highlighter={color:"#abcdef",width:25};
 value.strength=.7;value.pressureResponse=1.4;value.eraser="stroke";value.eraserWidth=36;
 savePenPreferences(store,value);
 expect(loadPenPreferences(store)).toEqual(value);
 expect(JSON.parse(store.getItem(OFFLINE_PEN_PREFERENCES_KEY)!)).toEqual(value);
 clearPenPreferences(store);
 expect(loadPenPreferences(store)).toEqual(defaultPenPreferences());
});
test("malformed, oversized, unknown or out-of-range data returns fresh defaults",()=>{
 const store=memory(),base=defaultPenPreferences();
 for(const raw of ["{","x".repeat(1025),JSON.stringify({...base,version:2}),JSON.stringify({...base,penOnly:true}),JSON.stringify({...base,note:"private"}),JSON.stringify({...base,pen:{color:"#123456",width:99}}),JSON.stringify({...base,pressureResponse:.1})]){
  store.setItem(OFFLINE_PEN_PREFERENCES_KEY,raw);
  expect(loadPenPreferences(store)).toEqual(base);
 }
 const first=loadPenPreferences(store);first.pen.width=9;
 expect(loadPenPreferences(store).pen.width).toBe(4);
});
test("invalid preferences and unavailable storage cannot silently claim success",()=>{
 const store=memory();
 expect(()=>savePenPreferences(store,{...defaultPenPreferences(),eraserWidth:0})).toThrow();
 expect(store.getItem(OFFLINE_PEN_PREFERENCES_KEY)).toBeNull();
 const unavailable={getItem:()=>{throw Error("blocked");},setItem:()=>{throw Error("quota");},removeItem:()=>{throw Error("blocked");}};
 expect(loadPenPreferences(unavailable)).toEqual(defaultPenPreferences());
 expect(()=>savePenPreferences(unavailable,defaultPenPreferences())).toThrow();
 expect(()=>clearPenPreferences(unavailable)).toThrow();
});
