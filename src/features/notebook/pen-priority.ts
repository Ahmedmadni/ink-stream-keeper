/** Software fallback: track actual pen contact and recent pen activity.
 * Contact dimensions are device-dependent, so no speculative palm classifier. */
export class PenPriority {
 private contacts=new Set<number>();
 private last=-Infinity;
 constructor(private readonly quietMs=800){}
 penDown(id:number,now:number){this.contacts.add(id);this.last=now;}
 penMove(now:number){this.last=now;}
 penEnd(id:number,now:number){this.contacts.delete(id);this.last=now;}
 reset(now:number){this.contacts.clear();this.last=now;}
 blocksTouch(now:number){return this.contacts.size>0||now-this.last<this.quietMs;}
}
