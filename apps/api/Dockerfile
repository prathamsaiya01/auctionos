# Build from monorepo root: docker build -f apps/api/Dockerfile .
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install OpenSSL for Prisma CLI/engine during build
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY packages/auction-engine/package.json packages/auction-engine/
COPY packages/notifications/package.json packages/notifications/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci

# Copy required backend/shared source and static poster assets
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web/public/images ./apps/web/public/images

# Generate Prisma client and compile all backend workspaces
RUN npx prisma generate --schema=packages/database/prisma/schema.prisma \
  && npm run build --workspace=@auctionos/shared \
  && npm run build --workspace=@auctionos/database \
  && npm run build --workspace=@auctionos/auction-engine \
  && npm run build --workspace=@auctionos/notifications \
  && npm run build --workspace=@auctionos/api

# ------------------------------------------------------------------
# Production runtime stage with Python 3 + Pillow + DejaVu fonts
# ------------------------------------------------------------------
FROM node:20-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    python3 \
    python3-pil \
    fonts-dejavu-core \
    fonts-dejavu-extra \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=10000
ENV PYTHON_BIN=python3

# Copy manifests & production dependencies + generated Prisma client
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/database/package.json packages/database/
COPY packages/auction-engine/package.json packages/auction-engine/
COPY packages/notifications/package.json packages/notifications/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci --omit=dev

# Copy compiled artifacts, Prisma client/schema, Python renderer & base poster plates
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/packages/database/prisma ./packages/database/prisma
COPY --from=builder /app/packages/auction-engine/dist ./packages/auction-engine/dist
COPY --from=builder /app/packages/notifications/dist ./packages/notifications/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/scripts ./apps/api/scripts
COPY --from=builder /app/apps/web/public/images ./apps/web/public/images

RUN mkdir -p /app/apps/api/storage/posters /app/storage/marquee-assets

EXPOSE 10000

CMD ["node", "apps/api/dist/server.js"]
