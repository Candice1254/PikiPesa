FROM node:22-slim

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm ci

# Copy backend & shared source
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

ENV DATABASE_URL="file:./pikipesa.db"

RUN npm run build:shared \
  && npm --workspace=@pikipesa/api run db:generate \
  && npm run build:api

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=10000

EXPOSE 10000

CMD ["sh", "-c", "cd /app/apps/api && npx prisma db push --skip-generate && node dist/db/seed.js && node dist/server.js"]
