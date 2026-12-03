---
name: Complaint access policy
description: Product scope of administrator permissions and registration receipts versus tracking
---

Existing administrators have citywide complaint access, not ward-scoped permissions; all may reopen complaints.

**Why:** The user explicitly specified the existing permission model and excluded introducing ward access rules.

**How to apply:** Do not infer a ward restriction from location filters or team assignment. A future permission change needs an explicit product requirement.

Registration is an immutable receipt; public tracking is the current-state projection protected by reference and mobile.

**Why:** An idempotent retry must return the original registration response even after administrators change priority/status, without exposing private operational content.

**How to apply:** Keep receipt recovery separate from tracking. Never add internal remarks, audit history, citizen contact or teams to public responses.
