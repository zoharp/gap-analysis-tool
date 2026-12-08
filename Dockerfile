# Orcanos Gap Scanner - one Node process serving dist/ and /api.
# node:sqlite is built in, so there is no native module to compile.

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 SQLITE_PATH=/data/gap-scanner.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json server.js ./
COPY api ./api
COPY src ./src
EXPOSE 8080
CMD ["node", "server.js"]
