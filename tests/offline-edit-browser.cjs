const {chromium}=require("playwright");
const {mkdtempSync,readFileSync,rmSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {resolve}=require("node:path");
const {execFileSync}=require("node:child_process");
const {createServer}=require("node:http");
const assert=require("node:assert/strict");
const root=resolve(__dirname,"..");
const accountId="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const noteId="33333333-3333-4333-8333-333333333333",editId="44444444-4444-4444-8444-444444444444";
const second="55555555-5555-4555-8555-555555555555",password="safe encrypted offline edit test";
(async()=>{
 const dir=mkdtempSync(resolve(tmpdir(),"memoflow-offline-edits-"));let server,context;
 try{
  const bundle=resolve(dir,"test.js");
  execFileSync("bun",["build",resolve(root,"tests/offline-edit-browser-entry.ts"),"--target=browser","--outfile="+bundle],{cwd:root,stdio:"inherit"});
  const js=readFileSync(bundle);
  server=createServer((req,res)=>{if(req.url==="/test.js"){res.writeHead(200,{"Content-Type":"text/javascript"});res.end(js);}else{res.writeHead(200,{"Content-Type":"text/html"});res.end('<!doctype html><script type="module" src="/test.js"></script>');}});
  await new Promise((done,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",done);});
  const url="http://127.0.0.1:"+server.address().port;
  const launch=()=>chromium.launchPersistentContext(resolve(dir,"profile"),{headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?["--no-sandbox","--disable-gpu","--disable-dev-shm-usage"]:[]});
  context=await launch();let page=context.pages()[0]||await context.newPage();
  await page.goto(url);await page.waitForFunction(()=>!!globalThis.offlineEditQA);
  const fixture=await page.evaluate(async({accountId,other,noteId,editId,second,password})=>{
   const qa=globalThis.offlineEditQA,p=qa.createPage({paper:"ledger"});
   const base={title:"دفتر خاص",content:qa.serializeNotebook({version:1,pages:[p]}),updated_at:"2026-12-01T06:00:00Z"};
   const draft={title:"تعديل محلي",content:qa.serializeNotebook({version:1,pages:[{...p,html:"<p>محتوى خاص</p>",strokes:[{id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:[[100,100],[300,200]]}]}]})};
   const edit={version:1,accountId,noteId,editId,base,draft};
   await qa.saveOfflineNotebookEdit(edit,password);
   let duplicate=false;try{await qa.saveOfflineNotebookEdit({...edit,draft:{...draft,title:"overwrite"}},password);}catch{duplicate=true;}
   await Promise.all([qa.saveOfflineNotebookEdit({...edit,editId:second},password),qa.saveOfflineNotebookEdit({...edit,accountId:other},password)]);
   const raw=await new Promise((resolve,reject)=>{const request=indexedDB.open("memoflow-encrypted-notebook-edits",1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction("revisions","readonly"),get=tx.objectStore("revisions").getAll();get.onsuccess=()=>resolve(JSON.stringify(get.result));get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();};});
   return {edit,duplicate,raw,list:await qa.listOfflineNotebookEdits(accountId,noteId)};
  },{accountId,other,noteId,editId,second,password});
  assert.equal(fixture.duplicate,true);assert.equal(fixture.list.length,2);
  assert.ok(!fixture.raw.includes("محتوى خاص"));assert.ok(!fixture.raw.includes("دفتر خاص"));assert.ok(!fixture.raw.includes(fixture.edit.draft.content));
  await context.close();context=null;
  context=await launch();page=context.pages()[0]||await context.newPage();await page.goto(url);await page.waitForFunction(()=>!!globalThis.offlineEditQA);
  const after=await page.evaluate(async({accountId,other,noteId,editId,second,password})=>{
   const qa=globalThis.offlineEditQA,id={accountId,noteId,editId};let wrong=false,foreign=false;
   try{await qa.openOfflineNotebookEdit(id,"incorrect local password");}catch{wrong=true;}
   try{await qa.openOfflineNotebookEdit({...id,accountId:other,editId:second},password);}catch{foreign=true;}
   return {edit:await qa.openOfflineNotebookEdit(id,password),own:await qa.listOfflineNotebookEdits(accountId,noteId),other:await qa.listOfflineNotebookEdits(other),wrong,foreign};
  },{accountId,other,noteId,editId,second,password});
  assert.deepEqual(after.edit,fixture.edit);assert.equal(after.own.length,2);assert.equal(after.other.length,1);
  assert.equal(after.wrong,true);assert.equal(after.foreign,true);
  const transfer=await page.evaluate(async({accountId,other,noteId,editId,password})=>{
   const qa=globalThis.offlineEditQA,id={accountId,noteId,editId},raw=await qa.exportOfflineNotebookEdit(id,password);
   const identical=await qa.importOfflineNotebookEdit(raw,accountId,noteId,password);
   let wrong=false,foreign=false,wrongNote=false,tamper=false,wrongExport=false;
   try{await qa.exportOfflineNotebookEdit(id,"incorrect password for export");}catch{wrongExport=true;}
   try{await qa.importOfflineNotebookEdit(raw,accountId,noteId,"incorrect password for import");}catch{wrong=true;}
   try{await qa.importOfflineNotebookEdit(raw,other,noteId,password);}catch{foreign=true;}
   try{await qa.importOfflineNotebookEdit(raw,accountId,crypto.randomUUID(),password);}catch{wrongNote=true;}
   const bad=JSON.parse(raw);bad.ciphertext=(bad.ciphertext[0]==="A"?"B":"A")+bad.ciphertext.slice(1);
   try{await qa.importOfflineNotebookEdit(JSON.stringify(bad),accountId,noteId,password);}catch{tamper=true;}
   const before=await qa.openOfflineNotebookEdit(id,password);
   let collision=false;
   const different=await qa.encryptOfflineNotebookEdit({...before,draft:{...before.draft,title:"different valid revision"}},password);
   try{await qa.importOfflineNotebookEdit(different,accountId,noteId,password);}catch{collision=true;}
   const retained=await qa.exportOfflineNotebookEdit(id,password);
   // Simulate another device: use a new browser profile/origin below.
   return {raw,identical:identical.status,wrong,foreign,wrongNote,tamper,wrongExport,before,collision,retained,count:(await qa.listOfflineNotebookEdits(accountId,noteId)).length};
  },{accountId,other,noteId,editId,password});
  assert.equal(transfer.identical,"exists");assert.equal(transfer.count,2);
  for(const key of ["wrong","foreign","wrongNote","tamper","wrongExport","collision"])assert.equal(transfer[key],true,key);
  assert.deepEqual(transfer.before,fixture.edit);assert.equal(transfer.retained,transfer.raw);assert.ok(!transfer.raw.includes("محتوى خاص"));
  // An isolated fresh profile simulates a separate local installation.
  const fresh=await chromium.launchPersistentContext(resolve(dir,"fresh"),{headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?["--no-sandbox","--disable-gpu","--disable-dev-shm-usage"]:[]});
  try{
   const freshPage=fresh.pages()[0]||await fresh.newPage();await freshPage.goto(url);await freshPage.waitForFunction(()=>!!globalThis.offlineEditQA);
   const imported=await freshPage.evaluate(async({accountId,noteId,editId,password,raw})=>{
    const qa=globalThis.offlineEditQA,id={accountId,noteId,editId};
    const first=await qa.importOfflineNotebookEdit(raw,accountId,noteId,password);
    const repeat=await qa.importOfflineNotebookEdit(raw,accountId,noteId,password);
    return {first:first.status,repeat:repeat.status,edit:await qa.openOfflineNotebookEdit(id,password),exported:await qa.exportOfflineNotebookEdit(id,password),count:(await qa.listOfflineNotebookEdits(accountId,noteId)).length};
   },{accountId,noteId,editId,password,raw:transfer.raw});
   assert.equal(imported.first,"inserted");assert.equal(imported.repeat,"exists");assert.equal(imported.count,1);
   assert.equal(imported.exported,transfer.raw);assert.deepEqual(imported.edit,fixture.edit);
  }finally{await fresh.close();}
  const archived=await page.evaluate(async({accountId,other,noteId,editId,second,password,raw})=>{
   const qa=globalThis.offlineEditQA,id={accountId,noteId,editId};
   const rejected=[];
   for(const [target,file,pass,active] of [
    [id,raw,"incorrect archive password",()=>true],
    [id,raw+" ",password,()=>true],
    [{...id,accountId:other},raw,password,()=>true],
    [{...id,editId:second},raw,password,()=>true],
    [id,raw,password,()=>false],
   ]){
    try{await qa.archiveOfflineNotebookEdit(target,file,pass,active);rejected.push(false);}catch{rejected.push(true);}
   }
   const before=await qa.listOfflineNotebookEdits(accountId,noteId);
   let calls=0,canceled=false;
   try{await qa.archiveOfflineNotebookEdit(id,raw,password,()=>++calls<4);}catch{canceled=true;}
   const retained=await qa.exportOfflineNotebookEdit(id,password);
   await qa.archiveOfflineNotebookEdit(id,raw,password,()=>true);
   const after=await qa.listOfflineNotebookEdits(accountId,noteId);
   const otherAfter=await qa.listOfflineNotebookEdits(other);
   let missing=false;try{await qa.openOfflineNotebookEdit(id,password);}catch{missing=true;}
   const restore=await qa.importOfflineNotebookEdit(raw,accountId,noteId,password);
   return {rejected,before,after,otherAfter,canceled,retained,missing,restore:restore.status,edit:await qa.openOfflineNotebookEdit(id,password)};
  },{accountId,other,noteId,editId,second,password,raw:transfer.raw});
  assert.deepEqual(archived.rejected,[true,true,true,true,true]);
  assert.equal(archived.canceled,true);assert.equal(archived.retained,transfer.raw);
  assert.equal(archived.before.length,2);assert.equal(archived.after.length,1);
  assert.equal(archived.after[0].editId,second);assert.equal(archived.otherAfter.length,1);
  assert.equal(archived.missing,true);assert.equal(archived.restore,"inserted");assert.deepEqual(archived.edit,fixture.edit);
  console.log("PASS: verified external archive removal, cancellation rollback, account isolation, and exact encrypted restoration.");
 }finally{if(context)await context.close();if(server)await new Promise(done=>server.close(done));rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
