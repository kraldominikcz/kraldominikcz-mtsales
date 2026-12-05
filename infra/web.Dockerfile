# syntax=docker/dockerfile:1
# Webová aplikace (React + Vite, PWA) + Caddy (HTTPS, reverzní proxy na API).
# Sestavení z kořene repozitáře: docker build -f infra/web.Dockerfile .
FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/domain/package.json packages/domain/
COPY packages/integrations/package.json packages/integrations/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@mtsales/web..."
COPY packages packages
COPY apps/web apps/web
RUN pnpm --filter @mtsales/web build

FROM caddy:2-alpine
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
