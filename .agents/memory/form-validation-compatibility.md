---
name: Form validation compatibility
description: Why resolver compatibility needs a runtime partial-form check, not only TypeScript.
---

Keep the React Hook Form Zod resolver compatible with the installed Zod major version.
Zod 4 needs a supporting resolver release (v5+); do not downgrade to the older v3 resolver.

**Why:** TypeScript passed with an incompatible resolver, but validating partially completed pole coordinates threw an uncaught Zod error. This interrupted map selection and also appeared as a dropdown DOM-removal failure.

**How to apply:** When updating form libraries, confirm that validating a partly filled form resolves to field errors instead of rejecting. Map clicks may validate while other required fields remain blank; this is normal user behavior.

Do not assume every `removeChild` error is a resolver problem. A later public cascading picker crashed on zone selection even with the compatible resolver and passing partial validation. Keeping its native selects mounted during dependent loading, rather than swapping them for skeletons, resolved the reproducible desktop/mobile failure.

**Why:** These two failures presented similar DOM-removal symptoms but needed different fixes.

**How to apply:** First distinguish a validation exception from a control-loading transition. Prefer stable native controls with disabled/loading options for cascading selections, and recheck the specific failed interaction.
