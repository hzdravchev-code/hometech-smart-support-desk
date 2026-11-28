FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
WORKDIR /srv/app
COPY --chmod=0644 package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chmod=0644 *.mjs *.js *.html *.css handbook.json ./
RUN mkdir -p .local uploads && chown node:node .local uploads
USER node
EXPOSE 3000 3264
CMD ["node","app.mjs"]
