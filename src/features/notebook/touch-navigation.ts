export type TouchPoint={x:number;y:number};
export function touchFrame(points:readonly TouchPoint[]){
 if(points.length<1||points.length>2||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw Error("Invalid touch frame");
 const [a,b]=points;return b?{center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(8,Math.hypot(b.x-a.x,b.y-a.y))}:{center:a,distance:0};
}
export function pinchScale(start:number,initialDistance:number,currentDistance:number):number{
 if(![start,initialDistance,currentDistance].every(Number.isFinite)||start<=0||initialDistance<=0||currentDistance<=0)throw Error("Invalid pinch");
 return Math.min(2.5,Math.max(.25,start*currentDistance/initialDistance));
}
