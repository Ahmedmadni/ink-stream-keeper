import {z} from "zod";
import {decode64,encode64} from "@/features/backup/format";
import {isNotebookContent,parseNotebook} from "@/features/notebook/model";

const FORMAT="memoflow-offline-notebook-edit";
const ITERATIONS=600_000;
const MAX_BYTES=12*1024*1024;
const MAX_CONTENT=5_000_000;
const uuid=z.string().uuid();
const text=z.object({title:z.string().max(2000),content:z.string().max(MAX_CONTENT)}).strict();
const revision=text.extend({updated_at:z.string().min(1).max(64).refine(v=>Number.isFinite(Date.parse(v)))}).strict();
const editSchema=z.object({
 version:z.literal(1),accountId:uuid,noteId:uuid,editId:uuid,
 base:revision,draft:text
}).strict();
const envelopeSchema=z.object({
 format:z.literal(FORMAT),version:z.literal(1),accountId:uuid,noteId:uuid,editId:uuid,
 kdf:z.literal("PBKDF2-SHA256"),iterations:z.literal(ITERATIONS),cipher:z.literal("AES-256-GCM"),
 salt:z.string().length(24),iv:z.string().length(16),ciphertext:z.string().max(Math.ceil((MAX_BYTES+16)/3)*4)
}).strict();
export type OfflineNotebookEdit=z.infer<typeof editSchema>;
export type OfflineEditIdentity=Pick<OfflineNotebookEdit,"accountId"|"noteId"|"editId">;
const encoder=new TextEncoder();
function passwordCheck(password:string){
 if(password.length<12||password.trim().length<12||password.length>256)throw Error("استخدم كلمة مرور قوية من 12 إلى 256 حرفًا.");
}
export function validateOfflineNotebookEdit(input:unknown):OfflineNotebookEdit{
 const edit=editSchema.parse(input);
 // Do not accept malformed wrappers or an accidental conversion to plain HTML.
 for(const content of [edit.base.content,edit.draft.content]){
  if(!isNotebookContent(content)||!parseNotebook(content))throw Error("تنسيق الدفتر المحلي غير صالح.");
 }
 return edit;
}
function identity(value:OfflineEditIdentity):string{
 return [uuid.parse(value.accountId),uuid.parse(value.noteId),uuid.parse(value.editId)].join("|");
}
function aad(value:OfflineEditIdentity):Uint8Array<ArrayBuffer>{
 return encoder.encode(FORMAT+"|v1|PBKDF2-SHA256:600000|AES-256-GCM|"+identity(value));
}
async function derive(password:string,salt:Uint8Array<ArrayBuffer>){
 const material=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:ITERATIONS,salt},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
/** Separate authenticated payload for one edit; never persist this plaintext
 * in the ordinary draft store. The archive snapshot remains unchanged. */
export async function encryptOfflineNotebookEdit(input:OfflineNotebookEdit,password:string):Promise<string>{
 passwordCheck(password);
 const edit=validateOfflineNotebookEdit(input);
 const plain=encoder.encode(JSON.stringify(edit));
 try{
  if(plain.length>MAX_BYTES)throw Error("تجاوز التعديل المحلي الحد الآمن للحجم.");
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(edit),tagLength:128},await derive(password,salt),plain);
  return JSON.stringify({format:FORMAT,version:1,accountId:edit.accountId,noteId:edit.noteId,editId:edit.editId,
    kdf:"PBKDF2-SHA256",iterations:ITERATIONS,cipher:"AES-256-GCM",salt:encode64(salt),iv:encode64(iv),ciphertext:encode64(new Uint8Array(cipher))});
 }finally{plain.fill(0);}
}
export async function decryptOfflineNotebookEdit(raw:string,password:string,expected:OfflineEditIdentity):Promise<OfflineNotebookEdit>{
 passwordCheck(password);const expectedIdentity=identity(expected);
 if(raw.length>Math.ceil((MAX_BYTES+16)/3)*4+4096)throw Error("التعديل المشفر كبير جدًا.");
 const env=envelopeSchema.parse(JSON.parse(raw));
 if(identity(env)!==expectedIdentity)throw Error("التعديل لا يخص الحساب والدفتر المحددين.");
 const salt=decode64(env.salt,16),iv=decode64(env.iv,12);
 if(salt.length!==16||iv.length!==12)throw Error("بيانات التشفير غير صالحة.");
 let plain:Uint8Array<ArrayBuffer>;
 try{
  plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad(env),tagLength:128},await derive(password,salt),decode64(env.ciphertext,MAX_BYTES+16)));
 }catch{throw Error("كلمة المرور غير صحيحة أو التعديل المحلي تالف.");}
 try{
  if(plain.length>MAX_BYTES)throw Error("التعديل يتجاوز الحد الآمن.");
  const edit=validateOfflineNotebookEdit(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(plain)));
  if(identity(edit)!==expectedIdentity)throw Error("هوية التعديل غير مطابقة.");
  return edit;
 }finally{plain.fill(0);}
}

type RemoteNote=z.infer<typeof revision>&{id:string;user_id:string};
const same=(a:z.infer<typeof text>,b:z.infer<typeof text>)=>a.title===b.title&&a.content===b.content;
/** Classification only: no server write, automatic conflict merge or deletion.
 * A subsequent upload must still use CAS against the fresh revision. */
export function classifyOfflineNotebookEdit(edit:OfflineNotebookEdit,remote:RemoteNote|null){
 const validated=validateOfflineNotebookEdit(edit);
 if(!remote)return "missing" as const;
 if(remote.id!==validated.noteId||remote.user_id!==validated.accountId)return "foreign" as const;
 if(!Number.isFinite(Date.parse(remote.updated_at)))return "conflict" as const;
 if(same(validated.draft,remote))return "already-saved" as const;
 if(same(validated.base,remote))return "ready" as const;
 return "conflict" as const;
}
