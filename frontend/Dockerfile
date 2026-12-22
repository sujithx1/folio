FROM oven/bun:1.3 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
# Same-origin deployment: the API is reached through Caddy at the same address.
ENV VITE_API_URL=""
RUN bun run build

FROM caddy:2-alpine
COPY --from=build /app/dist /srv
