import { browserAttachmentJournal } from "../src/features/notebook/vault-attachment-journal-idb";
import { savePreparedAttachment, readPreparedAttachment, listPreparedAttachmentIds, resumePreparedAttachment } from "../src/features/notebook/vault-attachment-journal";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";

Object.assign(globalThis, { journalQA: { browserAttachmentJournal, savePreparedAttachment, readPreparedAttachment, listPreparedAttachmentIds, resumePreparedAttachment, prepareAttachmentPackage } });
