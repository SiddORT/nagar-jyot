---
name: App Storage server writes
description: Replit sidecar signing avoids SDK project discovery failures during private server-side writes.
---

Use the documented App Storage sidecar signed-object protocol for server-mediated photo writes and deletion if the GCS SDK cannot discover a project in Replit.

**Why:** The current GCS SDK's direct save path failed with “Unable to detect a Project Id” despite the official empty-project external-account configuration. Sidecar-signed PUT and DELETE worked with the provisioned App Storage bucket. Do not invent a project ID or request credentials to work around this.

**How to apply:** For anonymous complaint photos, validate multipart bytes on the server and keep signed URLs entirely server-side. Anonymous registration is an explicit product requirement; do not introduce citizen authentication or expose a general-purpose public upload/attachment endpoint when maintaining it.
