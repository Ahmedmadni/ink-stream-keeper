import * as store from "../src/features/offline-archive/notebook-edit-storage";
import {encryptOfflineNotebookEdit} from "../src/features/offline-archive/notebook-edit-crypto";
import {createPage,serializeNotebook} from "../src/features/notebook/model";
Object.assign(globalThis,{offlineEditQA:{...store,createPage,serializeNotebook,encryptOfflineNotebookEdit}});
