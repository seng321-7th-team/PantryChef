# PantryChef API image (S3-29, ADR-011, sprint3-readiness §4).
# Built by docker compose from the backend folder: docker compose build api

# Same Node.js version as .nvmrc (ADR-012); CI fails if they differ.
ARG NODE_VERSION=26.14.0

FROM node:${NODE_VERSION}-alpine3.24 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# No dependency needs an install script, so none can run during the build.
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:${NODE_VERSION}-alpine3.24
ENV NODE_ENV=production \
    TZ=UTC \
    PORT=8080
WORKDIR /app
# package.json is read at runtime for the version in GET /v1/health.
# The files stay owned by root, so the node user can read but not change them.
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8080
# Ready only after the migrations ran and the database answers (IR-07): main.ts migrates before
# it listens, and /v1/health returns 503 while the database is down.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/v1/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist/main.js"]
