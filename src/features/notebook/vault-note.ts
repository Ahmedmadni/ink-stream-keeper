import { z } from "zod";
import { MAX_NOTEBOOK_BYTES, parseNotebook, type Notebook } from "./model";

const PREFIX = "MF_ENCRYPTED_NOTE_COPY_V1:";
const PREFIX_V2 = "MF_ENCRYPTED_NOTE_COPY_V2:";
// The notebook wrapper contains base64 plus an escaped search preview. A valid
// notebook must not fail vault copying at the old, smaller 1.5 MB string limit.
export const MAX_VAULT_NOTE_CONTENT_LENGTH = Math.ceil(MAX_NOTEBOOK_BYTES / 3) * 4 + 100_000;
const schema = z.object({
  version: z.literal(1),
  title: z.string().min(1).max(500),
  content: z.string().max(MAX_VAULT_NOTE_CONTENT_LENGTH),
  copiedAt: z.string().datetime({ offset: true }),
}).strict();

const linkedSchema = schema.extend({
  version: z.literal(2),
  attachments: z.object({ noteId: z.string().uuid(), transferId: z.string().uuid(), sha256: z.string().regex(/^[0-9a-f]{64}$/), count: z.number().int().min(0).max(32), size: z.number().int().positive().max(17302629) }).strict(),
}).strict();
export type LinkedVaultNoteCopy = z.infer<typeof linkedSchema>;
export type VaultNoteCopy = z.infer<typeof schema> | LinkedVaultNoteCopy;
export function serializeLinkedVaultNoteCopy(copy: LinkedVaultNoteCopy): string {
  const valid = linkedSchema.parse(copy);
  parseNotebook(valid.content);
  return PREFIX_V2 + JSON.stringify(valid);
}

/** Stored ONLY inside the vault entry's encrypted 'notes' field.
 * The original note stays outside the vault until separately deleted by user. */
export function serializeVaultNoteCopy(title: string, content: string, now = new Date().toISOString()): string {
  const copy = schema.parse({ version: 1, title, content, copiedAt: now });
  // Fail closed for damaged paged-note data before sending it into the vault.
  parseNotebook(content);
  return PREFIX + JSON.stringify(copy);
}
export function isVaultNoteCopy(value: string): boolean {
  return value.startsWith(PREFIX) || value.startsWith(PREFIX_V2);
}
export function parseVaultNoteCopy(value: string): VaultNoteCopy | null {
  if (!isVaultNoteCopy(value)) return null;
  const copy = value.startsWith(PREFIX_V2)
    ? linkedSchema.parse(JSON.parse(value.slice(PREFIX_V2.length)))
    : schema.parse(JSON.parse(value.slice(PREFIX.length)));
  parseNotebook(copy.content);
  return copy;
}
export function vaultNotePages(content: string): Notebook | null {
  return parseNotebook(content);
}
