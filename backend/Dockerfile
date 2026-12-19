# Built from the project root, because the app also needs db/migrations:
# docker build -f backend/Dockerfile .

FROM node:26-slim AS build
WORKDIR /app/backend

# Skips a large download that is only useful with an NVIDIA card
ENV ONNXRUNTIME_NODE_INSTALL=skip
COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend/tsconfig.json backend/tsconfig.build.json ./
COPY backend/src ./src
RUN npm run build

# The model runtime ships files for every system and for browsers (about
# 430 MB). Only the ones for this container's system are needed
RUN npm prune --omit=dev \
  && rm -rf node_modules/onnxruntime-web \
  && find node_modules/onnxruntime-node/bin -mindepth 3 -maxdepth 3 -type d \
    ! -path "*/linux/$(node -p process.arch)" -exec rm -rf {} +

FROM node:26-slim
WORKDIR /app/backend
ENV NODE_ENV=production HOST=0.0.0.0

# Same folders as in the repository: the code finds db/ and .cache/ from its
# own location
COPY --from=build /app/backend/package.json ./
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY db/migrations /app/db/migrations
RUN mkdir /app/.cache && chown node:node /app/.cache

USER node
EXPOSE 3000

# exec lets the server receive the stop signal and shut down cleanly
CMD ["sh", "-c", "node dist/scripts/migrate.js && exec node dist/server.js"]
