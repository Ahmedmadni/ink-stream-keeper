import {z} from "zod";
export const FAVORITE_PENS_KEY="memoflow.offline-favorite-pens.v1";
export const FAVORITE_PEN_COUNT=4;
const common={color:z.string().regex(/^#[0-9a-fA-F]{6}$/),opacity:z.number().finite().min(.1).max(1).optional()};
const favoriteSchema=z.discriminatedUnion("tool",[
 z.object({tool:z.literal("pen"),...common,width:z.number().int().min(1).max(10),strength:z.number().finite().min(0).max(1),pressureResponse:z.number().finite().min(.5).max(1.5),brush:z.literal("pencil").optional()}).strict(),
 z.object({tool:z.literal("highlighter"),...common,width:z.number().int().min(4).max(40)}).strict()
]);
export type FavoritePen=z.infer<typeof favoriteSchema>;
const schema=z.object({version:z.literal(1),slots:z.array(favoriteSchema.nullable()).length(FAVORITE_PEN_COUNT)}).strict();
type Store=Pick<Storage,"getItem"|"setItem">;
export function defaultFavoritePens():Array<FavoritePen|null>{
 return [{tool:"pen",color:"#293648",width:4,strength:0,pressureResponse:1},{tool:"pen",color:"#2563eb",width:4,strength:0,pressureResponse:1},{tool:"pen",color:"#dc2626",width:4,strength:0,pressureResponse:1},{tool:"highlighter",color:"#f2c94c",width:16}];
}
export function loadFavoritePens(store:Store):Array<FavoritePen|null>{
 try{const raw=store.getItem(FAVORITE_PENS_KEY);if(!raw||raw.length>2048)return defaultFavoritePens();
 const parsed=schema.safeParse(JSON.parse(raw));return parsed.success?parsed.data.slots:defaultFavoritePens();}
 catch{return defaultFavoritePens();}
}
export function saveFavoritePens(store:Store,slots:Array<FavoritePen|null>):void{
 const parsed=schema.parse({version:1,slots});
 store.setItem(FAVORITE_PENS_KEY,JSON.stringify(parsed));
}
