import {expect,test} from "bun:test";
import {createPage,serializeNotebook} from "../src/features/notebook/model";
import {encryptOfflineNotebookEdit,decryptOfflineNotebookEdit,classifyOfflineNotebookEdit,validateOfflineNotebookEdit,type OfflineNotebookEdit} from "../src/features/offline-archive/notebook-edit-crypto";
const password="safe offline notebook test phrase";
function fixture():OfflineNotebookEdit{
 const page=createPage({paper:"ledger"});
 const base=serializeNotebook({version:1,pages:[{...page,html:"<p>الأصل</p>"}]});
 const draft=serializeNotebook({version:1,pages:[{...page,html:"<p>تعديل محلي</p>",strokes:[{id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:[[100,200],[300,400]]}]}]});
 return {version:1,accountId:crypto.randomUUID(),noteId:crypto.randomUUID(),editId:crypto.randomUUID(),base:{title:"دفتر",content:base,updated_at:"2026-12-01T06:00:00Z"},draft:{title:"دفتر",content:draft}};
}
test("encrypted notebook edit round-trips original and modified geometry",async()=>{
 const edit=fixture(),encrypted=await encryptOfflineNotebookEdit(edit,password);
 expect(encrypted).not.toContain(edit.draft.content);expect(encrypted).not.toContain("دفتر");
 expect(await decryptOfflineNotebookEdit(encrypted,password,edit)).toEqual(edit);
 const another=await encryptOfflineNotebookEdit(edit,password);expect(another).not.toBe(encrypted);
},20000);
test("wrong note, account, edit identity, password and ciphertext cannot open the edit",async()=>{
 const edit=fixture(),encrypted=await encryptOfflineNotebookEdit(edit,password);
 for(const field of ["noteId","accountId","editId"] as const)
  await expect(decryptOfflineNotebookEdit(encrypted,password,{...edit,[field]:crypto.randomUUID()})).rejects.toThrow();
 await expect(decryptOfflineNotebookEdit(encrypted,"incorrect offline password",edit)).rejects.toThrow();
 const env=JSON.parse(encrypted);env.ciphertext=(env.ciphertext[0]==="A"?"B":"A")+env.ciphertext.slice(1);
 await expect(decryptOfflineNotebookEdit(JSON.stringify(env),password,edit)).rejects.toThrow();
},20000);
test("malformed notebook and legacy text are rejected without conversion",()=>{
 const edit=fixture();
 expect(()=>validateOfflineNotebookEdit({...edit,draft:{...edit.draft,content:"<p>plain</p>"}})).toThrow();
 expect(()=>validateOfflineNotebookEdit({...edit,draft:{...edit.draft,content:edit.draft.content+"<p>extra</p>"}})).toThrow();
});
test("fresh server revision classification preserves conflicts and rejects missing/foreign notes",()=>{
 const edit=fixture(),remote={...edit.base,id:edit.noteId,user_id:edit.accountId,updated_at:"2026-12-01T07:00:00Z"};
 expect(classifyOfflineNotebookEdit(edit,remote)).toBe("ready");
 expect(classifyOfflineNotebookEdit(edit,{...remote,...edit.draft})).toBe("already-saved");
 expect(classifyOfflineNotebookEdit(edit,{...remote,title:"other device"})).toBe("conflict");
 expect(classifyOfflineNotebookEdit(edit,{...remote,user_id:crypto.randomUUID()})).toBe("foreign");
 expect(classifyOfflineNotebookEdit(edit,null)).toBe("missing");
});
