# syntax=docker/dockerfile:1
# Build context: repository root (see docker-compose.yml).

FROM node:24-bookworm-slim AS base
# OpenSSL is required by Prisma's migration engine.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Workspace manifests first, so dependency layers are cached until they change.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/

# ---- build: compile the API, migrate step and seed script into apps/api/dist --
FROM base AS build
RUN npm ci --workspace @ed/api --workspace @ed/shared
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build --workspace @ed/api

# ---- runtime: production dependencies + compiled output only -----------------
FROM base AS runtime
ENV NODE_ENV=production
RUN npm ci --omit=dev --workspace @ed/api && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=10 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# The API only serves. Migrations are a separate deploy step run from this same image:
#   node dist/migrate.js   (the `migrate` service in docker-compose.yml)
# --import loads tracing first; it does nothing unless OTEL_* variables configure an exporter.
CMD ["node", "--import", "./dist/instrumentation.js", "dist/server.js"]
