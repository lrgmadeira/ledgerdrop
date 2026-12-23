FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
RUN pnpm build

FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir -p /var/lib/ledgerdrop/jobs && chown node:node /var/lib/ledgerdrop/jobs && chmod 700 /var/lib/ledgerdrop/jobs
COPY --from=build --chown=node:node /app ./
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
USER node
CMD ["node","server.js"]
