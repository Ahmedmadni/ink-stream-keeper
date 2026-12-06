import { browserAttachmentJournal, readJournalUsage } from "../src/features/notebook/vault-attachment-journal-idb";
import { savePreparedAttachment, readPreparedAttachment, listPreparedAttachmentIds, resumePreparedAttachment } from "../src/features/notebook/vault-attachment-journal";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";

Object.assign(globalThis, { journalQA: { browserAttachmentJournal, readJournalUsage, savePreparedAttachment, readPreparedAttachment, listPreparedAttachmentIds, resumePreparedAttachment, prepareAttachmentPackage } });
