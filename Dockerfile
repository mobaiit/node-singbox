FROM node:lts-slim

ARG TARGETARCH
ARG SING_BOX_VERSION=1.12.12
ARG CLOUDFLARED_VERSION=2026.12.0
ARG KOMARI_AGENT_VERSION=1.6.20

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        openssl \
        curl \
        procps \
        ca-certificates \
        tar \
    && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    arch="${TARGETARCH}"; \
    case "${arch}" in \
        amd64|arm64) ;; \
        *) echo "Unsupported architecture: ${arch}"; exit 1 ;; \
    esac; \
    tarball="sing-box-${SING_BOX_VERSION}-linux-${arch}.tar.gz"; \
    curl -fsSL --retry 3 --retry-delay 2 \
        "https://github.com/SagerNet/sing-box/releases/download/v${SING_BOX_VERSION}/${tarball}" \
        -o "/tmp/${tarball}"; \
    tar -xzf "/tmp/${tarball}" -C /tmp; \
    install -m 0755 "/tmp/sing-box-${SING_BOX_VERSION}-linux-${arch}/sing-box" /usr/local/bin/sing-box; \
    curl -fsSL --retry 3 --retry-delay 2 \
        "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${arch}" \
        -o /usr/local/bin/cloudflared; \
    curl -fsSL --retry 3 --retry-delay 2 \
        "https://github.com/komari-monitor/komari-agent/releases/download/${KOMARI_AGENT_VERSION}/komari-agent-linux-${arch}" \
        -o /usr/local/bin/komari-agent; \
    chmod 0755 /usr/local/bin/cloudflared /usr/local/bin/komari-agent; \
    rm -rf "/tmp/${tarball}" "/tmp/sing-box-${SING_BOX_VERSION}-linux-${arch}"

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY index-docker.js ./

EXPOSE 3000
CMD ["node", "index-docker.js"]
