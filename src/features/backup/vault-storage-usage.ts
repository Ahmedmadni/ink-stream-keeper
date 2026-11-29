import {z} from "zod";
import {MAX_ATTACHMENT_BYTES} from "./format";
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const schema=z.object({accountId:z.string().uuid(),committedCount:count,committedBytes:count,stagedCount:count,stagedKnownBytes:count,unknownSizeCount:count,missingCount:count,sizeConflictCount:count,ordinaryBytes:count,backupLimitBytes:z.literal(MAX_ATTACHMENT_BYTES)}).strict();
export type VaultStorageUsage=z.infer<typeof schema>;
export function parseVaultStorageUsage(input:unknown,accountId:string):VaultStorageUsage {
  const data=schema.parse(input);
  if(data.accountId!==accountId||!Number.isSafeInteger(data.committedBytes+data.ordinaryBytes)||
    data.missingCount+data.sizeConflictCount>data.committedCount)throw Error("Invalid usage response");
  return data;
}
export function storageUsageStatus(data:VaultStorageUsage) {
  const bytes=data.committedBytes+data.ordinaryBytes;
  return {bytes,remaining:Math.max(0,data.backupLimitBytes-bytes),overLimit:bytes>data.backupLimitBytes,integrityWarning:data.missingCount>0||data.sizeConflictCount>0||data.unknownSizeCount>0};
}
