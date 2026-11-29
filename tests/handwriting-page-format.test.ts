import {test,expect} from "bun:test";
import {createPage,serializeNotebook,parseNotebook} from "../src/features/notebook/model";
import {recognizedTextPage,recognitionPageFormat,validateRecognitionFormat} from "../src/features/notebook/handwriting";
test("reviewed page formatting persists without changing original page or ink",()=>{
 const source=createPage({paper:"grid",size:"a5",orientation:"landscape",fontSize:16,lineSpacing:32});
 const before=JSON.stringify(source);
 const added=recognizedTextPage(source,"ضَرِيبَة ١٢\n<test> & 20","ruqaa",{fontSize:24,lineSpacing:42,paper:"plain"});
 expect(JSON.stringify(source)).toBe(before);expect(added.id).not.toBe(source.id);
 expect(added).toMatchObject({paper:"plain",size:"a5",orientation:"landscape",fontSize:24,lineSpacing:42,strokes:[],stickers:[]});
 expect(added.html).toContain("ضَرِيبَة ١٢<br>&lt;test&gt; &amp; 20");
 expect(parseNotebook(serializeNotebook({version:1,pages:[source,added]}))?.pages[1]).toEqual(added);
});
test("defaults preserve source paper and enforce legible spacing",()=>{
 const source=createPage({fontSize:24,lineSpacing:20,paper:"ledger"});
 const f=recognitionPageFormat(source);expect(f).toEqual({fontSize:24,lineSpacing:32,paper:"source"});
 expect(recognizedTextPage(source,"123","ibm",f).paper).toBe("ledger");
 for(const value of [{...f,fontSize:25},{...f,lineSpacing:20},{...f,lineSpacing:57},{...f,fontSize:NaN}])expect(()=>validateRecognitionFormat(value)).toThrow();
});
