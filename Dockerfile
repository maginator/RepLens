# syntax=docker/dockerfile:1
FROM node:24-trixie AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY web ./web
COPY shared ./shared
RUN npm run build && npm prune --omit=dev

FROM node:24-trixie-slim AS runtime
LABEL org.opencontainers.image.source="https://github.com/maginator/RepLens" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist/web ./dist/web
COPY package.json LICENSE ./
COPY server ./server
COPY shared ./shared
RUN mkdir /data && chown node:node /data
ENV REPLENS_DATA=/data NODE_ENV=production
VOLUME /data
EXPOSE 4318
USER node
# With REPLENS_TLS other than off the check talks https and skips verification, in this command only.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD node -e "const t=(process.env.REPLENS_TLS||'off')!=='off';require(t?'https':'http').get({host:'127.0.0.1',port:process.env.REPLENS_PORT||4318,path:'/api/health',rejectUnauthorized:false},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server/index.js"]
