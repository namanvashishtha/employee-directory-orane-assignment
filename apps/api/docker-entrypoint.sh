#!/bin/sh
# Container start-up: apply pending migrations, seed (idempotent), then run the API.
set -e

echo "Applying database migrations..."
../../node_modules/.bin/prisma migrate deploy

if [ "${SEED_ON_START:-true}" = "true" ]; then
  echo "Seeding sample data (safe to repeat)..."
  node dist/seed.js
fi

exec node dist/server.js
