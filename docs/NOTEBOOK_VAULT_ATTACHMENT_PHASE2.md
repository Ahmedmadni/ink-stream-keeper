# Attachment transfer phase 2 — binary persistence format

MFA1 defines a bounded binary envelope for the phase 1 ciphertext. It uses a fixed version marker, file count, and length-prefixed IV/ciphertext frames. It avoids base64 overhead, excludes plaintext metadata, rejects truncated or oversized input, and preserves ordering. Authentication remains the responsibility of decryptAttachments after each read. Tests exercise Blob persistence, all truncation offsets, invalid framing, tampered ciphertext, and independence from mutated input. The format exposes ciphertext lengths and file count; it is not a metadata padding scheme.

No network storage or UI has been enabled. The next phase needs private storage RLS, stable transfer IDs, read-back validation, source revision checks and recovery tests. Never delete the original as part of this step.
