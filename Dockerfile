FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim AS toolchain
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM toolchain AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY scripts/build.mjs ./scripts/build.mjs
RUN npm run build

FROM toolchain AS test
COPY . .
RUN npm run check:config && npm run check

FROM toolchain AS development
ENV NODE_ENV=development
COPY --chown=node:node tsconfig.json tsconfig.build.json ./
COPY --chown=node:node src ./src
USER node
EXPOSE 3000
CMD ["node", "--import", "tsx", "src/server.ts"]

FROM node:22-bookworm-slim AS certificates
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
COPY deploy/docker/create-local-certificates.sh /create-certificates.sh
ENTRYPOINT ["sh", "/create-certificates.sh"]

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node scripts/migrate.mjs ./scripts/migrate.mjs
COPY --chown=node:node scripts/start.mjs ./scripts/start.mjs
COPY --chown=node:node scripts/mfa-setup.mjs ./scripts/mfa-setup.mjs
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
