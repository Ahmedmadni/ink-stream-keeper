const { chromium } = require("playwright");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { resolve } = require("node:path");
const { execFileSync } = require("node:child_process");
const { createServer } = require("node:http");
const assert = require("node:assert/strict");
const root = resolve(__dirname, "..");
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const note = "33333333-3333-4333-8333-333333333333";
const transfer = "44444444-4444-4444-8444-444444444444";
const foreign = "55555555-5555-4555-8555-555555555555";

(async () => {
  const dir = mkdtempSync(resolve(tmpdir(), "memoflow-journal-"));
  let server, context;
  try {
    const bundle = resolve(dir, "test.js");
    execFileSync("bun", ["build", resolve(root, "tests/vault-attachment-journal-browser-entry.ts"), "--target=browser", "--outfile=" + bundle], { cwd:root, stdio:"inherit" });
    const js = readFileSync(bundle);
    server = createServer((req,res) => {
      if(req.url === "/test.js") { res.writeHead(200,{"Content-Type":"text/javascript"});res.end(js); }
      else {res.writeHead(200,{"Content-Type":"text/html"});res.end('<!doctype html><script type="module" src="/test.js"></script>');}
    });
    await new Promise((done,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",done);});
    const url = "http://127.0.0.1:" + server.address().port;
    const launch=()=>chromium.launchPersistentContext(resolve(dir,"profile"),{
      headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
      args:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?["--no-sandbox","--disable-gpu","--disable-dev-shm-usage"]:[],
    });
    context=await launch();
    let page=context.pages()[0]||await context.newPage();
    await page.goto(url);await page.waitForFunction(()=>!!globalThis.journalQA);
    const before=await page.evaluate(async ({owner,other,note,transfer,foreign})=>{
      const qa=globalThis.journalQA, store=qa.browserAttachmentJournal;
      const key=await crypto.subtle.importKey("raw",new Uint8Array(32).fill(7),"AES-GCM",false,["encrypt","decrypt"]);
      const active=async()=>{};
      const make=(userId,transferId)=>qa.prepareAttachmentPackage([{id:"a",name:"private.pdf",mime:"application/pdf",bytes:new Uint8Array([9,0,255]).buffer}],{userId,noteId:note,transferId},key);
      const pkg=await make(owner,transfer);
      await qa.savePreparedAttachment(pkg,"revision-secret",key,store,active);
      await qa.savePreparedAttachment(await make(other,foreign),"foreign-revision",key,store,active);
      let duplicate=false;
      try{await qa.savePreparedAttachment(pkg,"wrong",key,store,active);}catch{duplicate=true;}
      return {duplicate,ids:await qa.listPreparedAttachmentIds(owner,store,active),bytes:Array.from(new Uint8Array(await pkg.body.arrayBuffer()))};
    },{owner,other,note,transfer,foreign});
    assert.equal(before.duplicate,true);assert.deepEqual(before.ids,[transfer]);
    await context.close();context=null;
    // Close Chromium completely; reopen its disk profile, not just the page.
    context=await launch();page=context.pages()[0]||await context.newPage();
    await page.goto(url);await page.waitForFunction(()=>!!globalThis.journalQA);
    const after=await page.evaluate(async ({owner,other,transfer,foreign})=>{
      const qa=globalThis.journalQA,store=qa.browserAttachmentJournal;
      const key=await crypto.subtle.importKey("raw",new Uint8Array(32).fill(7),"AES-GCM",false,["encrypt","decrypt"]);
      const active=async()=>{};
      const read=await qa.readPreparedAttachment(owner,transfer,key,store,active);
      let denied=false,locked=false,checks=0;
      try{await qa.readPreparedAttachment(other,transfer,key,store,active);}catch{denied=true;}
      try{await qa.listPreparedAttachmentIds(owner,store,async()=>{if(++checks===2)throw Error("locked");});}catch{locked=true;}
      let uploaded=null,writes=0;
      const port={assertActive:active,async download(){return uploaded;},async uploadNew(_path,blob){uploaded=blob;writes++;}};
      const revisionCheck=async(_id,rev)=>{if(rev!=="revision-secret")throw Error("revision");};
      await qa.resumePreparedAttachment(owner,transfer,key,store,port,revisionCheck);
      await qa.resumePreparedAttachment(owner,transfer,key,store,port,revisionCheck);
      return {revision:read.sourceRevision,bytes:Array.from(new Uint8Array(await read.prepared.body.arrayBuffer())),
        ids:await qa.listPreparedAttachmentIds(owner,store,active),otherIds:await qa.listPreparedAttachmentIds(other,store,active),denied,locked,writes};
    },{owner,other,transfer,foreign});
    assert.deepEqual(after.bytes,before.bytes);assert.equal(after.revision,"revision-secret");
    assert.deepEqual(after.ids,[transfer]);assert.deepEqual(after.otherIds,[foreign]);
    assert.equal(after.denied,true);assert.equal(after.locked,true);assert.equal(after.writes,1);
    const cleanup=await page.evaluate(async ({owner,transfer})=>{
      const store=globalThis.journalQA.browserAttachmentJournal;
      const id=owner+"/"+transfer+".mfa";
      const original=await store.get(id);
      const usage=()=>globalThis.journalQA.readJournalUsage(owner,async()=>{});
      const expectedBytes=original.body.size+2*(original.iv.length+original.ct.length);
      const initialUsage=await usage();
      if(initialUsage.count!==1||initialUsage.bytes!==expectedBytes)throw Error("Initial journal usage mismatch");
      const bytes=new Uint8Array(await original.body.arrayBuffer());
      bytes[bytes.length-1]^=1;
      const wrong={...original,body:new Blob([bytes],{type:original.body.type})};
      const rejected=await store.removeIfUnchanged(wrong,()=>true);
      const retained=await store.get(id);
      let checks=0,aborted=false;
      try{await store.removeIfUnchanged(original,()=>++checks<5);}catch{aborted=true;}
      const retainedAfterLock=!!(await store.get(id));
      const removed=await store.removeIfUnchanged(original,()=>true);
      let insertChecks=0,insertAborted=false;
      try{await store.add(original,()=>++insertChecks<3);}catch{insertAborted=true;}
      if(!insertAborted||await store.get(id))throw Error("Invalidated restore transaction must roll back");
      await store.add(original,()=>true);
      if(!(await store.get(id)))throw Error("Active restore transaction must persist");
      await store.removeIfUnchanged(original,()=>true);
      const emptyUsage=await usage();
      if(emptyUsage.count!==0||emptyUsage.bytes!==0)throw Error("Usage not cleared after verified cleanup");
      const makeRecord=(index,userId=owner,size=original.body.size)=>{
        const transferId="99999999-9999-4999-8999-"+String(index).padStart(12,"0");
        return {...original,id:userId+"/"+transferId+".mfa",userId,transferId,body:new Blob([new Uint8Array(size)],{type:"application/octet-stream"})};
      };
      // Fill the account with small ciphertext records, then ensure concurrent
      // additions cannot both claim the final slot.
      for(let i=0;i<31;i++)await store.add(makeRecord(i));
      const outcomes=await Promise.allSettled([store.add(makeRecord(31)),store.add(makeRecord(32))]);
      if(outcomes.filter(v=>v.status==="fulfilled").length!==1)throw Error("Count quota race");
      const keys=await store.listKeys(owner+"/");
      if(keys.length!==32)throw Error("Existing records lost at count quota");
      const full=await usage();
      if(full.count!==32||full.bytes!==32*expectedBytes)throw Error("Concurrent insertion usage mismatch");
      await store.add(makeRecord(33,"22222222-2222-4222-8222-222222222222"));
      const isolated=await usage();
      if(isolated.count!==full.count||isolated.bytes!==full.bytes)throw Error("Foreign account affected journal usage");
      let usageChecks=0,usageLocked=false;
      try{await globalThis.journalQA.readJournalUsage(owner,async()=>{if(++usageChecks===2)throw Error("locked");});}catch{usageLocked=true;}
      if(!usageLocked)throw Error("Usage result exposed after session invalidation");
      // Use isolated test account for logical byte quota without affecting
      // the 32 small entries in the first account.
      const byteOwner="77777777-7777-4777-8777-777777777777";
      for(let i=0;i<3;i++)await store.add(makeRecord(i,byteOwner,16*1024*1024));
      let byteRejected=false;
      try{await store.add(makeRecord(3,byteOwner,16*1024*1024));}catch{byteRejected=true;}
      if(!byteRejected||(await store.listKeys(byteOwner+"/")).length!==3)throw Error("Byte quota must retain existing records");
      return {rejected,retained:!!retained,aborted,retainedAfterLock,removed,missing:!(await store.get(id))};
    },{owner,transfer});
    assert.deepEqual(cleanup,{rejected:false,retained:true,aborted:true,retainedAfterLock:true,removed:true,missing:true});
    console.log("PASS: encrypted IndexedDB journal persists across Chromium restart; account discovery, duplicate protection, lock, retry and exact-byte cleanup.");
  } finally {
    if(context)await context.close();
    if(server)await new Promise(done=>server.close(done));
    rmSync(dir,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
