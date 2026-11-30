import {penFavoritesKey} from "./pen-favorites";
export const INK_COLOR_FAMILIES=[
 {name:"محايد",base:"#334155"},{name:"أحمر",base:"#dc2626"},{name:"برتقالي",base:"#ea580c"},
 {name:"أصفر",base:"#ca8a04"},{name:"أخضر",base:"#16a34a"},{name:"فيروزي",base:"#0d9488"},
 {name:"أزرق",base:"#2563eb"},{name:"بنفسجي",base:"#7c3aed"},{name:"وردي",base:"#db2777"}
] as const;
export const RECENT_INK_LIMIT=12;
type Storage=Pick<globalThis.Storage,"getItem"|"setItem"|"removeItem">;
export function normalizeInkColor(value:unknown):string{
 if(typeof value!=="string"||!/^#[0-9a-f]{6}$/i.test(value))throw Error("لون غير صالح");
 return value.toLowerCase();
}
export function inkShades(base:string):string[]{
 const hex=normalizeInkColor(base).slice(1);
 const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
 return [0.78,0.52,0.26,0,-0.2,-0.4,-0.62].map(amount=>"#"+rgb.map(c=>Math.round(amount>=0?c+(255-c)*amount:c*(1+amount)).toString(16).padStart(2,"0")).join(""));
}
export function recentInkKey(scope:string){return penFavoritesKey(scope).replace(":pen-favorites:",":recent-ink-colors:");}
export function readRecentInkColors(storage:Storage,scope:string):string[]{
 const raw=storage.getItem(recentInkKey(scope));if(raw===null)return [];
 if(raw.length>512)throw Error("بيانات ألوان غير صالحة");
 const data:unknown=JSON.parse(raw);
 if(!Array.isArray(data)||data.length>RECENT_INK_LIMIT)throw Error("بيانات ألوان غير صالحة");
 const values=data.map(normalizeInkColor);if(new Set(values).size!==values.length)throw Error("ألوان مكررة");return values;
}
export function rememberInkColor(storage:Storage,scope:string,color:string):string[]{
 const value=normalizeInkColor(color),next=[value,...readRecentInkColors(storage,scope).filter(c=>c!==value)].slice(0,RECENT_INK_LIMIT);
 storage.setItem(recentInkKey(scope),JSON.stringify(next));return next;
}
export function clearRecentInkColors(storage:Storage,scope:string){storage.removeItem(recentInkKey(scope));}

export const FAVORITE_INK_LIMIT=12;
export function favoriteInkKey(scope:string){return penFavoritesKey(scope).replace(":pen-favorites:",":favorite-ink-colors:");}
export function readFavoriteInkColors(storage:Storage,scope:string):string[]{
 const raw=storage.getItem(favoriteInkKey(scope));if(raw===null)return [];
 if(raw.length>512)throw Error("بيانات الألوان المفضلة غير صالحة");
 const data:unknown=JSON.parse(raw);
 if(!Array.isArray(data)||data.length>FAVORITE_INK_LIMIT)throw Error("بيانات الألوان المفضلة غير صالحة");
 const colors=data.map(normalizeInkColor);
 if(new Set(colors).size!==colors.length)throw Error("ألوان مكررة");
 return colors;
}
/** Read fresh, change only the chosen color. Never evict an existing favorite. */
export function updateFavoriteInkColor(storage:Storage,scope:string,color:string,add:boolean):string[]{
 const c=normalizeInkColor(color),old=readFavoriteInkColors(storage,scope);
 if(add&&old.includes(c)||!add&&!old.includes(c))return old;
 if(add&&old.length>=FAVORITE_INK_LIMIT)throw Error("الحد الأقصى 12 لونًا مفضلًا");
 const next=add?[...old,c]:old.filter(v=>v!==c);
 storage.setItem(favoriteInkKey(scope),JSON.stringify(next));return next;
}
export function clearFavoriteInkColors(storage:Storage,scope:string){storage.removeItem(favoriteInkKey(scope));}

export type InkRGB=[number,number,number];
export function hexToInkRGB(color:string):InkRGB{
 const hex=normalizeInkColor(color);
 return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
}
export function inkRGBToHex(rgb:InkRGB):string{
 if(rgb.length!==3||rgb.some(n=>!Number.isInteger(n)||n<0||n>255))throw Error("قنوات اللون من 0 إلى 255");
 return "#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("");
}
export function parseInkRGBFields(fields:readonly string[]):InkRGB|null{
 if(fields.length!==3||fields.some(v=>!/^\d{1,3}$/.test(v)||Number(v)>255))return null;
 return [Number(fields[0]),Number(fields[1]),Number(fields[2])];
}
