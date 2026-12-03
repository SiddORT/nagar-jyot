---
name: Generated contract validation
description: URL date coercion and stale generated declarations in merged workspaces
---

OpenAPI date-time query values arrive as strings, but this project's Orval
`useDates` configuration emits non-coercing Date validators for those queries.
Adapt the URL boundary with strict ISO timestamp validation and conversion before
using the generated contract; do not weaken the accepted timestamp format.

**Why:** A valid alert drilldown timestamp was rejected even though the generated
client sent the correct ISO string. Response dates have separate coercion.

**How to apply:** Check the actual generated validator whenever adding a date-time
query parameter, rather than assuming query and response coercion match.

After merged/forked code changes, incremental TypeScript metadata can claim a
library is up to date while its ignored declaration outputs still reflect older
exports.

**Why:** Correct schema exports appeared missing to leaf typechecks until the
library declarations were force-rebuilt.

**How to apply:** If source exports are present but leaf checks say otherwise,
force the library build once before editing correct imports or schema barrels.
