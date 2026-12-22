FROM oven/bun:1.3 AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.3
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json drizzle.config.ts ./
COPY src ./src
# The embedding model downloads here on first use; mount a volume to keep it between restarts.
ENV HF_HOME=/app/.cache/huggingface
EXPOSE 4100
# Apply database migrations, then start the server.
CMD ["sh", "-c", "bun src/db/migrate.ts && bun src/index.ts"]
