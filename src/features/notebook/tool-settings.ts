import {z} from "zod";
import {penFavoritesKey,penPresetSchema} from "./pen-favorites";
const schema=z.object({
 version:z.literal(1),pen:penPresetSchema,
 marker:z.object({color:z.string().regex(/^#[0-9a-fA-F]{6}$/),width:z.number().int().min(4).max(40)}).strict(),
 eraser:z.object({width:z.number().int().min(6).max(60),kind:z.enum(["segment","stroke"])}).strict(),
 penOnly:z.boolean(),
}).strict();
export type ToolSettings=z.infer<typeof schema>;
type Storage=Pick<globalThis.Storage,"getItem"|"setItem"|"removeItem">;
export const toolSettingsKey=(scope:string)=>penFavoritesKey(scope).replace(":pen-favorites:",":tool-settings:");
export function readToolSettings(storage:Storage,scope:string):ToolSettings|null{
 const raw=storage.getItem(toolSettingsKey(scope));if(raw===null)return null;
 if(raw.length>4096)throw Error("إعدادات الأدوات غير صالحة.");
 return schema.parse(JSON.parse(raw));
}
export function writeToolSettings(storage:Storage,scope:string,value:ToolSettings):void{
 const next=schema.parse(value);
 readToolSettings(storage,scope);
 storage.setItem(toolSettingsKey(scope),JSON.stringify(next));
}
export function clearToolSettings(storage:Storage,scope:string):void{storage.removeItem(toolSettingsKey(scope));}
