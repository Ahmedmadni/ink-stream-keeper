import {expect,test} from "bun:test";
import {defaultPenPreferences,loadPenPreferences,savePenPreferences} from "../src/features/offline-archive/pen-preferences";
import {defaultFavoritePens,loadFavoritePens,saveFavoritePens} from "../src/features/offline-archive/pen-favorites";
import {storedInkOpacity,effectiveInkOpacity} from "../src/features/notebook/ink-opacity";
import {createPage,parseNotebook,serializeNotebook,type InkStroke} from "../src/features/notebook/model";
function memory(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},removeItem:(key:string)=>{data.delete(key);}};
}
test("legacy settings and new pencil/opacity preferences remain compatible",()=>{
 const store=memory(),legacy=defaultPenPreferences();
 savePenPreferences(store,legacy);expect(loadPenPreferences(store)).toEqual(legacy);
 const next=defaultPenPreferences();
 next.pen={...next.pen,brush:"pencil",opacity:.45};
 next.highlighter={...next.highlighter,opacity:.6};
 savePenPreferences(store,next);expect(loadPenPreferences(store)).toEqual(next);
 const slots=defaultFavoritePens();slots[0]={tool:"pen",color:"#123456",width:4,strength:.2,pressureResponse:1,brush:"pencil",opacity:.45};
 slots[3]={tool:"highlighter",color:"#abcdef",width:16,opacity:.6};
 saveFavoritePens(store,slots);expect(loadFavoritePens(store)).toEqual(slots);
 expect(()=>savePenPreferences(store,{...next,pen:{...next.pen,opacity:0}})).toThrow();
});
test("new graphite strokes retain appearance through serialization without altering old defaults",()=>{
 const page=createPage({paper:"ledger"});
 const original:InkStroke={id:crypto.randomUUID(),tool:"pen",color:"#293648",width:4,points:[[100,100],[200,200]]};
 const graphite:InkStroke={...original,id:crypto.randomUUID(),brush:"pencil",opacity:.45};
 const marker:InkStroke={...original,id:crypto.randomUUID(),tool:"highlighter",width:16};
 const restored=parseNotebook(serializeNotebook({version:1,pages:[{...page,strokes:[original,graphite,marker]}]}))?.pages[0].strokes;
 expect(restored).toEqual([original,graphite,marker]);
 expect(restored?.map(effectiveInkOpacity)).toEqual([1,.45,.34]);
 expect(storedInkOpacity("pen",1)).toBeUndefined();
 expect(storedInkOpacity("highlighter",.34)).toBeUndefined();
});
