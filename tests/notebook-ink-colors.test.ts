import {test,expect} from "bun:test";
import {inkShades,INK_COLOR_FAMILIES,rememberInkColor,readRecentInkColors,recentInkKey,clearRecentInkColors,readFavoriteInkColors,updateFavoriteInkColor,favoriteInkKey,clearFavoriteInkColors} from "../src/features/notebook/ink-colors";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
const store=()=>{const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};};
test("seven valid shades per family preserve base color and lighten/darken",()=>{
 for(const f of INK_COLOR_FAMILIES){const c=inkShades(f.base);expect(c.length).toBe(7);expect(c[3]).toBe(f.base);expect(new Set(c).size).toBe(7);expect(c.every(x=>/^#[0-9a-f]{6}$/.test(x))).toBe(true);}
 expect(()=>inkShades("red")).toThrow();
});
test("recent palette is bounded deduplicated and scoped to the account",()=>{
 const s=store();for(let i=0;i<15;i++)rememberInkColor(s,a,"#"+i.toString(16).padStart(6,"0"));
 expect(readRecentInkColors(s,a).length).toBe(12);
 rememberInkColor(s,a,"#00000A");expect(readRecentInkColors(s,a)[0]).toBe("#00000a");expect(readRecentInkColors(s,b)).toEqual([]);
 rememberInkColor(s,b,"#ffffff");clearRecentInkColors(s,a);expect(readRecentInkColors(s,b)).toEqual(["#ffffff"]);
});
test("corrupt history is never silently overwritten",()=>{
 const s=store();s.setItem(recentInkKey(a),'["bad"]');
 expect(()=>rememberInkColor(s,a,"#ffffff")).toThrow();expect(s.getItem(recentInkKey(a))).toBe('["bad"]');
});

test("favorite colors are explicit, ordered, independent of recent colors and account scoped",()=>{
 const s=store();updateFavoriteInkColor(s,a,"#ABCDEF",true);updateFavoriteInkColor(s,a,"#abcdef",true);
 updateFavoriteInkColor(s,a,"#123456",true);rememberInkColor(s,a,"#ffffff");
 expect(readFavoriteInkColors(s,a)).toEqual(["#abcdef","#123456"]);
 expect(readRecentInkColors(s,a)).toEqual(["#ffffff"]);expect(readFavoriteInkColors(s,b)).toEqual([]);
 updateFavoriteInkColor(s,a,"#abcdef",false);expect(readFavoriteInkColors(s,a)).toEqual(["#123456"]);
 updateFavoriteInkColor(s,b,"#000000",true);clearFavoriteInkColors(s,a);expect(readFavoriteInkColors(s,b)).toEqual(["#000000"]);
});
test("favorite cap never evicts a saved color and corrupted favorites are preserved",()=>{
 const s=store();for(let i=0;i<12;i++)updateFavoriteInkColor(s,a,"#"+i.toString(16).padStart(6,"0"),true);
 const before=s.getItem(favoriteInkKey(a));expect(()=>updateFavoriteInkColor(s,a,"#ffffff",true)).toThrow();expect(s.getItem(favoriteInkKey(a))).toBe(before);
 s.setItem(favoriteInkKey(a),'["broken"]');expect(()=>updateFavoriteInkColor(s,a,"#ffffff",true)).toThrow();
 expect(s.getItem(favoriteInkKey(a))).toBe('["broken"]');
});
