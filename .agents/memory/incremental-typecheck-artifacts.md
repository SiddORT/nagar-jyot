---
name: Incremental typecheck artifacts
description: How to distinguish stale library declarations from real missing exports after a fork or merge
---

If typechecking reports missing database or generated API exports that are present in source, force a library declaration rebuild before changing source.

**Why:** An ordinary incremental library build reported success while retaining older declarations in this workspace; a forced rebuild removed the apparent missing-export errors without any source changes.

**How to apply:** Run `pnpm exec tsc --build --force`, then the normal root typecheck. Do not broaden a narrowly scoped task to fix source errors until stale declarations have been ruled out.
