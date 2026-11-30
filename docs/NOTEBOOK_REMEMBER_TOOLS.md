# Remember drawing tools

Explicit opt-in to remember ordinary pen, highlighter, eraser and pen-only preferences locally per account. Restores validated data on mount, writes on changed settings, explicit removal, never overwrite a corrupt record, account change remounts scoped workspace. A removed record from another tab is not recreated by an already active session. Experimental opacity opt-in and alpha are intentionally excluded. Other tabs otherwise use last-writer-wins local preferences. No notebook data changes. Two unit tests and a browser reload regression; CI pending.
