import { Capacitor, registerPlugin } from "@capacitor/core";
import { reviewCandidates } from "@/features/notebook/handwriting-review";
import {validateRecognitionPreContext} from "@/features/notebook/handwriting";
import type { recognitionInput } from "@/features/notebook/handwriting";

type Input = ReturnType<typeof recognitionInput> & {preContext?:string};
type Status = { supported: boolean; ready: boolean; language?: "ar"; experimental?: boolean };
type Plugin = {
  getStatus(): Promise<Status>; downloadModel(options?: {wifiOnly?: boolean}): Promise<void>; deleteModel(): Promise<void>;
  recognize(input: Input): Promise<{ candidates: string[]; language: "ar" }>;
  cancel(): Promise<void>;
};
const plugin = registerPlugin<Plugin>("MemoFlowHandwriting");
async function deadline<T>(promise: Promise<T>, ms: number, message: string, cancel = false): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => { if (cancel) void plugin.cancel().catch(() => {}); reject(new Error(message)); }, ms);
    })]);
  } finally { clearTimeout(timer); }
}
function available() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" &&
    Capacitor.isPluginAvailable("MemoFlowHandwriting");
}
export const handwriting = {
  async status(): Promise<Status> {
    if (!available()) return { supported: false, ready: false };
    return deadline(plugin.getStatus(), 15000, "لم يستجب محرك التعرف. أغلق التجربة وافتحها مجددًا.");
  },
  async download(options: {wifiOnly?: boolean} = {wifiOnly:true}) { if (!available()) throw new Error("التعرف المحلي متاح في نسخة أندرويد التي تتضمن المحرك فقط."); await plugin.downloadModel({wifiOnly:options.wifiOnly!==false}); },
  async remove() { if (available()) await plugin.deleteModel(); },
  async recognize(input: Input) {
    if (!available()) throw new Error("محرك التعرف المحلي غير متاح في هذه النسخة.");
    const request={...input,...(input.preContext!==undefined?{preContext:validateRecognitionPreContext(input.preContext)}:{})};
    const result = await deadline(plugin.recognize(request), 30000, "استغرق التعرف وقتًا طويلًا. حدد سطرًا أصغر وحاول مجددًا.", true);
    if(result.language!=="ar")throw new Error("لغة نتيجة التعرف غير متطابقة.");
    return reviewCandidates(result.candidates);
  },
  async cancel() { if (available()) await plugin.cancel(); },
};
