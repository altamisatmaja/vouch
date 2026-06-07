# Single image, one ENTRYPOINT, two modes (shared pipeline):
#   docker run ... vouch-handover            -> HTTP server (POST /handover)
#   docker run ... vouch-handover sample     -> one-shot CLI, prints handover, exits
# Run via tsx (no build step), per the locked stack.
FROM node:22-slim

WORKDIR /app

# Install deps first for layer caching. NODE_ENV is left unset here so dev deps
# (tsx, typescript) — needed to run — are installed; it is set to production afterwards.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY data ./data

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# No args -> server. Args (e.g. "sample") -> CLI. GEMINI_API_KEY is passed at run time.
ENTRYPOINT ["npx", "tsx", "src/index.ts"]
