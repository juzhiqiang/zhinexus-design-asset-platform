# Multi-stage Linux (linux/amd64) build for the offline Docker deployment bundle.
# - api / preview-gateway only receive their verified production dependency closures (no frontend, SDK, CLI or browser).
# - gallery / admin run Next.js production builds with runtime API origin injection (SERVER_IP configured via .env).

ARG NODE_RUNTIME_IMAGE=node:26.13.0-bookworm-slim@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68

FROM ${NODE_RUNTIME_IMAGE} AS builder
ENV CI=true
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /workspace

RUN npm install -g pnpm@12.18.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json tsconfig.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
COPY apps/preview-gateway/package.json apps/preview-gateway/
COPY apps/gallery/package.json apps/gallery/
COPY apps/admin/package.json apps/admin/
COPY packages/charts-core/package.json packages/charts-core/
COPY packages/charts-vue/package.json packages/charts-vue/
COPY packages/charts-react/package.json packages/charts-react/
COPY packages/component-cli/package.json packages/component-cli/
COPY examples/vue/package.json examples/vue/
COPY examples/react/package.json examples/react/

RUN pnpm install --frozen-lockfile --ignore-scripts
RUN pnpm rebuild esbuild || true

COPY packages/contracts packages/contracts
COPY apps/api apps/api
COPY apps/preview-gateway apps/preview-gateway
COPY apps/gallery apps/gallery
COPY apps/admin apps/admin
COPY scripts/verify-service-staging.ts scripts/verify-service-staging.ts

# Build contracts, backend services, and both Next.js frontends on Linux.
RUN pnpm --filter @company/contracts build \
  && pnpm --filter @company/platform-api build \
  && pnpm --filter @company/preview-gateway build \
  && pnpm --filter @company/gallery build \
  && pnpm --filter @company/admin build

# Export strict production closures for backend services and verify them.
RUN mkdir -p /staging-services /staging-frontends \
  && pnpm --filter @company/platform-api deploy --prod --legacy /staging-services/api \
  && pnpm --filter @company/preview-gateway deploy --prod --legacy /staging-services/preview \
  && pnpm exec tsx scripts/verify-service-staging.ts /staging-services \
  && pnpm --filter @company/gallery deploy --prod --legacy /staging-frontends/gallery \
  && cp -r apps/gallery/dist /staging-frontends/gallery/dist \
  && cp -r apps/gallery/public /staging-frontends/gallery/public \
  && cp apps/gallery/next.config.ts /staging-frontends/gallery/next.config.ts \
  && pnpm --filter @company/admin deploy --prod --legacy /staging-frontends/admin \
  && cp -r apps/admin/dist /staging-frontends/admin/dist \
  && cp apps/admin/next.config.ts /staging-frontends/admin/next.config.ts

FROM ${NODE_RUNTIME_IMAGE} AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
USER node

FROM runtime AS api
USER root
RUN mkdir -p /var/run/zhinexus-init && chown node:node /var/run/zhinexus-init
USER node
COPY --chown=node:node --from=builder /staging-services/api/ /app/
CMD ["node", "dist/server.js"]

FROM runtime AS preview-gateway
COPY --chown=node:node --from=builder /staging-services/preview/ /app/
CMD ["node", "dist/server.js"]

FROM runtime AS gallery
COPY --chown=node:node --from=builder /staging-frontends/gallery/ /app/
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "5173"]

FROM runtime AS admin
COPY --chown=node:node --from=builder /staging-frontends/admin/ /app/
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "5177"]
