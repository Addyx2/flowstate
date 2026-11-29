#!/usr/bin/env bash
# Vercel build: migrate over the direct (unpooled) connection, seed demo data
# on previews only and only into an empty database, then build.
set -euo pipefail

export DATABASE_URL="${DATABASE_URL:-${POSTGRES_URL:-}}"
DIRECT_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}"

DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy

if [ "${VERCEL_ENV:-}" != "production" ]; then
  DATABASE_URL="$DIRECT_URL" SEED_IF_EMPTY=1 npx tsx prisma/seed.ts
fi

npm run build
