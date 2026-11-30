import type {InkStroke} from "./model";
export function defaultInkOpacity(tool:InkStroke["tool"]):number{return tool==="highlighter"?.34:1;}
export function effectiveInkOpacity(stroke:Pick<InkStroke,"tool"|"opacity">):number{return stroke.opacity??defaultInkOpacity(stroke.tool);}
export function storedInkOpacity(tool:InkStroke["tool"],value:number):number|undefined{
 if(!Number.isFinite(value)||value<.1||value>1)throw Error("عتامة الحبر يجب أن تكون بين 10% و100%.");
 return value===defaultInkOpacity(tool)?undefined:value;
}
