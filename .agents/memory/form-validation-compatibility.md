---
name: Form validation compatibility
description: Why resolver compatibility needs a runtime partial-form check, not only TypeScript.
---

Keep the React Hook Form Zod resolver compatible with the installed Zod major version.
Zod 4 needs a supporting resolver release (v5+); do not downgrade to the older v3 resolver.

**Why:** TypeScript passed with an incompatible resolver, but validating partially completed pole coordinates threw an uncaught Zod error. This interrupted map selection and also appeared as a dropdown DOM-removal failure.

**How to apply:** When updating form libraries, confirm that validating a partly filled form resolves to field errors instead of rejecting. Map clicks may validate while other required fields remain blank; this is normal user behavior.
