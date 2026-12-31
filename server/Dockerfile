# The API, grading worker, sandbox and migrations: one image, started with different
# commands (see deploy/compose.yaml). Build from the repo root:
#   docker build -f server/Dockerfile -t stepladder-server .
FROM node:26-slim AS base
WORKDIR /app
# Node no longer ships Corepack, which picks the Yarn version from package.json
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN npm install --global --force corepack@0.36.0 && corepack enable
COPY server/package.json server/yarn.lock server/.yarnrc.yml ./

FROM base AS build
RUN yarn install --frozen-lockfile
COPY server/ ./
RUN yarn build

FROM base AS dependencies
RUN yarn install --frozen-lockfile --production && yarn cache clean

FROM node:26-slim
WORKDIR /app
# The MikroORM settings make its CLI use the compiled config, migrations and seeders: the
# image has no TypeScript. Running migrations would otherwise also rewrite the snapshot file.
# The base seed profile only adds missing reference rows; the others add demo accounts.
ENV NODE_ENV=production \
    MIKRO_ORM_CLI_PREFER_TS=false \
    MIKRO_ORM_CLI_CONFIG=./dist/src/mikro-orm.config.js \
    MIKRO_ORM_MIGRATIONS_SNAPSHOT_ON_MIGRATE=false
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY server/package.json ./
COPY server/agent-docs ./agent-docs
COPY server/grader-tools ./grader-tools
USER node
EXPOSE 4000
CMD ["node", "dist/src/main"]
