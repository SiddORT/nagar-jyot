#!/bin/bash
set -e
pnpm install --frozen-lockfile
# Workspace setup only. Never synchronize destructively or auto-migrate a
# production process. Production SQL requires an explicit operator review.
if [ "${NODE_ENV:-development}" = "production" ]; then
  echo "Production migrations require explicit operator review." >&2
  exit 1
fi
node scripts/src/apply-complaint-migration.mjs
pnpm --filter @workspace/scripts exec tsx src/apply-admin-complaint-migration.mjs
