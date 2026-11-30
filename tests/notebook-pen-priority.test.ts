import {test,expect} from "bun:test";
import {PenPriority} from "../src/features/notebook/pen-priority";
test("pen contact wins even after long hold, then starts quiet period at release",()=>{
 const p=new PenPriority();expect(p.blocksTouch(0)).toBe(false);
 p.penDown(1,100);expect(p.blocksTouch(5000)).toBe(true);
 p.penMove(6000);p.penEnd(1,7000);expect(p.blocksTouch(7799)).toBe(true);expect(p.blocksTouch(7800)).toBe(false);
});
test("multiple contacts, hover activity and focus reset remain bounded",()=>{
 const p=new PenPriority();p.penDown(1,0);p.penDown(2,100);p.penEnd(1,1000);expect(p.blocksTouch(3000)).toBe(true);
 p.reset(3100);expect(p.blocksTouch(3899)).toBe(true);expect(p.blocksTouch(3900)).toBe(false);
 p.penMove(4000);expect(p.blocksTouch(4799)).toBe(true);expect(p.blocksTouch(4800)).toBe(false);
});
