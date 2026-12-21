FROM nginxinc/nginx-unprivileged:1.27-alpine

ARG VERSION=dev

USER root
# the multiplayer relay (a small Node WebSocket server, proxied by nginx at /ws)
RUN apk add --no-cache nodejs npm
WORKDIR /opt/relay
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force && apk del npm
COPY server/relay.js ./
COPY start.sh /start.sh
RUN chmod +x /start.sh

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY site/ /usr/share/nginx/html/
RUN echo "${VERSION}" > /usr/share/nginx/html/version.txt
WORKDIR /
USER 101

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz && wget -qO- http://127.0.0.1:8080/ws/healthz || exit 1
ENTRYPOINT ["/start.sh"]
