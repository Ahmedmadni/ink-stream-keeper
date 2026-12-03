import {expect,test} from "bun:test";
import {defaultFavoritePens,loadFavoritePens,saveFavoritePens,FAVORITE_PENS_KEY} from "../src/features/offline-archive/pen-favorites";
function memory(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}
test("favorite slots roundtrip independently of notes or accounts",()=>{
 const store=memory(),slots=defaultFavoritePens();
 slots[0]={tool:"pen",color:"#123456",width:9,strength:.7,pressureResponse:1.4};
 slots[1]=null;slots[2]={tool:"highlighter",color:"#abcdef",width:30};
 saveFavoritePens(store,slots);expect(loadFavoritePens(store)).toEqual(slots);
 expect(JSON.parse(store.getItem(FAVORITE_PENS_KEY)!)).toEqual({version:1,slots});
});
test("malformed and invalid slots use fresh defaults",()=>{
 const store=memory();
 for(const raw of ["{","x".repeat(2049),JSON.stringify({version:1,slots:[]}),JSON.stringify({version:1,slots:[{tool:"pen",color:"#abcdef",width:30,strength:0,pressureResponse:1},null,null,null]}),JSON.stringify({version:1,slots:defaultFavoritePens(),note:"private"})]){
  store.setItem(FAVORITE_PENS_KEY,raw);expect(loadFavoritePens(store)).toEqual(defaultFavoritePens());
 }
 expect(()=>saveFavoritePens(store,[])).toThrow();
});
test("storage failures do not report success",()=>{
 const store={getItem:()=>{throw Error("blocked");},setItem:()=>{throw Error("quota");}};
 expect(loadFavoritePens(store)).toEqual(defaultFavoritePens());
 expect(()=>saveFavoritePens(store,defaultFavoritePens())).toThrow();
});
