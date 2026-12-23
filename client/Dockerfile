# The web client. Build from the repo root (the build reads VERSION and server/agent-docs):
#   docker build -f client/Dockerfile --build-arg SITE_URL=https://labs.example.edu -t stepladder-client .
FROM node:26-slim AS build
WORKDIR /repo/client
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --force corepack@0.36.0 && corepack enable
COPY client/package.json client/yarn.lock client/.yarnrc.yml ./
RUN yarn install --immutable
COPY VERSION /repo/VERSION
COPY server/agent-docs /repo/server/agent-docs
COPY client/ ./
# The public address, for full links in generated files. Pages use a same-origin /api instead
ARG SITE_URL
RUN BUILD_STANDALONE=true NEXT_PUBLIC_API_URL= SITE_URL="$SITE_URL" yarn build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /repo/client/.next/standalone ./
COPY --from=build --chown=node:node /repo/client/.next/static ./.next/static
COPY --from=build --chown=node:node /repo/client/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
