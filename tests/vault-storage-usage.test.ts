import {test,expect} from "bun:test";
import {parseVaultStorageUsage,storageUsageStatus} from "../src/features/backup/vault-storage-usage";
const accountId="11111111-1111-4111-8111-111111111111";
const base={accountId,committedCount:1,committedBytes:100,stagedCount:2,stagedKnownBytes:999,unknownSizeCount:0,missingCount:0,sizeConflictCount:0,ordinaryBytes:200,backupLimitBytes:33554432};
test("only committed and ordinary bytes count toward backup limit",()=>{
  expect(storageUsageStatus(parseVaultStorageUsage(base,accountId))).toEqual({bytes:300,remaining:33554132,overLimit:false,integrityWarning:false});
  expect(storageUsageStatus(parseVaultStorageUsage({...base,ordinaryBytes:33554432,missingCount:1},accountId))).toMatchObject({overLimit:true,remaining:0,integrityWarning:true});
});
test("rejects foreign, malformed and inconsistent usage responses",()=>{
  for(const data of [{...base,accountId:"22222222-2222-4222-8222-222222222222"},{...base,stagedCount:-1},{...base,missingCount:2},{...base,backupLimitBytes:1}])expect(()=>parseVaultStorageUsage(data,accountId)).toThrow();
});
