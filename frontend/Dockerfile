# PantryChef web image (S3-29, ADR-011, sprint3-readiness §4): the React build served by nginx,
# which also forwards /v1 to the api container. Built by docker compose: docker compose build web

# Same Node.js version as .nvmrc (ADR-012); CI fails if they differ.
ARG NODE_VERSION=26.14.0

FROM node:${NODE_VERSION}-alpine3.24 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# No dependency needs an install script, so none can run during the build.
RUN npm ci --ignore-scripts
COPY . .
# Vite reads these at build time (src/api/createOrdersService.ts). "http" calls the API under
# VITE_API_BASE_URL, which nginx forwards to the api container; "mock" builds the sample-data demo.
ARG VITE_ORDERS_MODE=http
ARG VITE_API_BASE_URL=/v1
RUN npm run build

FROM nginx:1.30.8-alpine3.24
ENV TZ=UTC
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Run as the nginx user and not as root: it needs its own place for the process ID and the cache.
# Docker lets every user in a container open port 80.
RUN sed -i -e '/^user /d' -e 's#/run/nginx.pid#/tmp/nginx.pid#' /etc/nginx/nginx.conf \
  && chown nginx:nginx /var/cache/nginx
USER nginx
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
