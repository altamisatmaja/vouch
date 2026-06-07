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
# Default provider: open-source model on Hugging Face. Override with MODEL_PROVIDER=gemini.
ENV MODEL_PROVIDER=huggingface
EXPOSE 3000

# No args -> server. Args (e.g. "sample") -> CLI. The model credential (HF_TOKEN, or
# GEMINI_API_KEY when MODEL_PROVIDER=gemini) is passed at run time, never baked in.
ENTRYPOINT ["npx", "tsx", "src/index.ts"]
