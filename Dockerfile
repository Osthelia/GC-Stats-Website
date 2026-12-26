# syntax=docker/dockerfile:1

# GC-Stats V2 (apps/web), npm workspaces monorepo build.
#
# Stages:
#   runtime  -> base image of the final stages, with the pending Debian security fixes
#   deps     -> installs the full workspace tree (incl. devDependencies)
#   builder  -> runs `next build` (output: "standalone", see next.config.mjs)
#   cube-model -> Data Explorer model (packages/cube/model) only
#   migrator -> drizzle-orm + pg only, applies packages/db/drizzle and syncs the permissions (no drizzle-kit)
#   runner   -> slim runtime image, only the traced standalone server

ARG NODE_VERSION=24-slim

FROM node:${NODE_VERSION} AS base
WORKDIR /repo

# The official Node image can lag behind Debian security updates, which Trivy flags.
FROM node:${NODE_VERSION} AS runtime
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY packages/map-stats-engine/package.json packages/map-stats-engine/package.json
COPY packages/lol-stats-engine/package.json packages/lol-stats-engine/package.json
# Workspace layout must exist before `npm ci` so symlinks land correctly.
RUN npm ci

FROM base AS builder
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/apps/web/node_modules ./apps/web/node_modules
COPY --from=deps /repo/packages ./packages
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Optional CDN host for /_next/static (e.g. https://static.gc-stats.app). Baked into the build by Next.js, so an image built
# with it points at that host everywhere it runs. Empty = assets served by the app itself.
ARG ASSET_PREFIX=
ENV ASSET_PREFIX=${ASSET_PREFIX}
# Commit of the build: a page opened on an older one reloads instead of navigating (version skew).
ARG NEXT_DEPLOYMENT_ID=
ENV NEXT_DEPLOYMENT_ID=${NEXT_DEPLOYMENT_ID}
# In-cluster URL of Osthelia ID, baked into the /o-id rewrite.
ARG OSTHELIA_ID_INTERNAL_URL=
ENV OSTHELIA_ID_INTERNAL_URL=${OSTHELIA_ID_INTERNAL_URL}
RUN npm run build --workspace=apps/web

# Migration image (Argo CD PreSync Job, and `docker compose run migrate`): drizzle-orm and pg only, installed from
# packages/db/migrate/package-lock.json, plus the raw drizzle/ SQL folder and migrate.mjs. No drizzle-kit, esbuild or tsx
# (they pulled in the whole workspace and a vulnerable esbuild binary): nothing to scan or patch beyond the base image.
FROM node:${NODE_VERSION} AS migrator-deps
WORKDIR /app
COPY packages/db/migrate/package.json packages/db/migrate/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM runtime AS migrator
ENV NODE_ENV=production
# npm and corepack ship their own dependency copies and are not needed at runtime.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
COPY --from=migrator-deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node packages/db/migrate/package.json packages/db/migrate/migrate.mjs ./
COPY --chown=node:node packages/db/drizzle ./drizzle
# Permissions catalog, synced into the database after the migrations (see migrate.mjs).
COPY --chown=node:node packages/db/src/permissions.ts ./permissions.ts
USER node
CMD ["node", "migrate.mjs"]

# Data Explorer model of this commit, copied into the shared Cube instance by an initContainer: it follows the migrations
# (views of the "cube" schema). Built with `--target cube-model`.
FROM busybox:1.37 AS cube-model
COPY packages/cube/model /model

FROM runtime AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
# Image processing (sharp) allocates from many threads: with glibc's default arenas the freed memory is not given back
# and the process stays at its peak.
ENV MALLOC_ARENA_MAX=2

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# `output: "standalone"` traces only the node_modules this app actually
# needs and mirrors the monorepo path (outputFileTracingRoot in
# next.config.mjs), public/ and .next/static are not included and must be
# copied in separately.
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/web/public ./apps/web/public

# npm, yarn and corepack are not needed at runtime and their bundled dependencies (brace-expansion, undici...) are flagged by Trivy
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn*

USER nextjs
EXPOSE 3000

CMD ["node", "apps/web/server.js"]
