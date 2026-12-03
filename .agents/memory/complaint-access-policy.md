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

The public pole gallery is **Active poles only**; inactive, under-maintenance and archived poles are outside its scope.

**Why:** The user explicitly confirmed “Active poles only” for the public gallery.

**How to apply:** Preserve this eligibility rule when refining public discovery; do not treat the gallery as a public inventory of every status.
