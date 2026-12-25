# Self-hosted Family Planz: a standalone Node server (SvelteKit adapter-node).
# Build:  docker build -t family-planz .
# Run:    see docker-compose.selfhost.yml and docs/guides/self-hosting.md
#
# The Vercel deployment does not use this file.

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# `prepare` runs svelte-kit sync, which needs the config and sources.
RUN npm ci --ignore-scripts
COPY . .
# Build-time placeholders only: prerendering imports the server entry, which
# insists on a DATABASE_URL and the secrets but never connects (migrations off).
# None of these values reach the runtime image.
ENV ADAPTER=node \
    NODE_ENV=production \
    NODE_OPTIONS=--max-old-space-size=4096 \
    PUBLISH_PROTOTYPES=0 \
    DATABASE_DISABLE_MIGRATIONS=1 \
    DATABASE_URL=postgres://build:build@127.0.0.1:5432/build \
    BETTER_AUTH_SECRET=build-placeholder-not-a-secret \
    EMAILSECRET=build-placeholder-not-a-secret \
    NOREPLYEMAIL=noreply@example.invalid \
    RESEND_API_KEY=re_build_placeholder
RUN npx svelte-kit sync && npm run build
RUN npm prune --omit=dev --ignore-scripts

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/scripts/selfhost-cron.mjs ./scripts/selfhost-cron.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "build"]
