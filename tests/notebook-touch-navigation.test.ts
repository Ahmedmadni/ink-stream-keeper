import {test,expect} from "bun:test";
import {touchFrame,pinchScale} from "../src/features/notebook/touch-navigation";
test("touch frames use midpoint and physical distance without division by zero",()=>{
 expect(touchFrame([{x:10,y:20}])).toEqual({center:{x:10,y:20},distance:0});
 expect(touchFrame([{x:0,y:0},{x:30,y:40}])).toEqual({center:{x:15,y:20},distance:50});
 expect(touchFrame([{x:0,y:0},{x:0,y:0}]).distance).toBe(8);
 expect(()=>touchFrame([])).toThrow();
});
test("pinch scale is bounded and proportional",()=>{
 expect(pinchScale(1,100,150)).toBe(1.5);
 expect(pinchScale(1,100,900)).toBe(2.5);
 expect(pinchScale(1,100,1)).toBe(.25);
 expect(()=>pinchScale(1,0,100)).toThrow();
});
