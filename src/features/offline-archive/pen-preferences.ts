import {z} from "zod";

export const OFFLINE_PEN_PREFERENCES_KEY="memoflow.offline-pen-preferences.v1";
const color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
const schema=z.object({
 version:z.literal(1),
 pen:z.object({color,width:z.number().int().min(1).max(10),opacity:z.number().finite().min(.1).max(1).optional(),brush:z.literal("pencil").optional()}).strict(),
 highlighter:z.object({color,width:z.number().int().min(4).max(40),opacity:z.number().finite().min(.1).max(1).optional()}).strict(),
 strength:z.number().finite().min(0).max(1),
 pressureResponse:z.number().finite().min(.5).max(1.5),
 eraser:z.enum(["segment","stroke"]),
 eraserWidth:z.number().int().min(6).max(60)
}).strict();
export type PenPreferences=z.infer<typeof schema>;
export function defaultPenPreferences():PenPreferences{
 return {version:1,pen:{color:"#293648",width:4},highlighter:{color:"#f2c94c",width:16},strength:0,pressureResponse:1,eraser:"segment",eraserWidth:20};
}
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export function loadPenPreferences(store:Store):PenPreferences{
 try{
  const raw=store.getItem(OFFLINE_PEN_PREFERENCES_KEY);
  if(!raw||raw.length>1024)return defaultPenPreferences();
  const value=schema.safeParse(JSON.parse(raw));
  return value.success?value.data:defaultPenPreferences();
 }catch{return defaultPenPreferences();}
}
export function savePenPreferences(store:Store,value:PenPreferences):void{
 const valid=schema.parse(value);
 store.setItem(OFFLINE_PEN_PREFERENCES_KEY,JSON.stringify(valid));
}
export function clearPenPreferences(store:Store):void{
 store.removeItem(OFFLINE_PEN_PREFERENCES_KEY);
}
