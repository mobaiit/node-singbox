FROM node:lts-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        openssl \
        curl \
        procps \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY tmp/bin/sing-box /usr/local/bin/sing-box
COPY tmp/bin/cloudflared /usr/local/bin/cloudflared
COPY tmp/bin/komari-agent /usr/local/bin/komari-agent

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY index-docker.js ./

EXPOSE 3000
CMD ["node", "index-docker.js"]
