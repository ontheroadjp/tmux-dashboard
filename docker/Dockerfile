# syntax=docker/dockerfile:1
# Build context is the repository root (see compose.yml).

FROM node:22-bookworm-slim AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build && npm prune --omit=dev

# tmux client and server must speak the same protocol version, so tmux is built
# from source to match the host (check with `tmux -V`; override with TMUX_VERSION).
FROM debian:bookworm-slim AS tmux-build
ARG TMUX_VERSION=3.6
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential bison pkg-config ca-certificates curl \
        libevent-dev libncurses-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
RUN curl -fsSL "https://github.com/tmux/tmux/releases/download/${TMUX_VERSION}/tmux-${TMUX_VERSION}.tar.gz" \
        | tar xz --strip-components=1 \
    && ./configure --prefix=/opt/tmux \
    && make -j"$(nproc)" \
    && make install

FROM node:22-bookworm-slim

ARG APP_UID=1000
ARG APP_GID=1000

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        python3 python3-venv procps lsof ca-certificates libevent-core-2.1-7 libncurses6 \
    && rm -rf /var/lib/apt/lists/*

# Reuse the image's non-root "node" user, remapped to the host user's uid/gid so
# that the host tmux socket (owned by that uid) is accessible.
RUN groupmod -o -g "${APP_GID}" node \
    && usermod -o -u "${APP_UID}" -g "${APP_GID}" node \
    && mkdir -p /app \
    && chown -R "${APP_UID}:${APP_GID}" /app

COPY --from=tmux-build /opt/tmux/bin/tmux /usr/local/bin/tmux

WORKDIR /app
USER node

COPY --chown=node:node backend/requirements.txt backend/requirements.txt
RUN python3 -m venv backend/venv \
    && backend/venv/bin/pip install --no-cache-dir -r backend/requirements.txt

COPY --chown=node:node backend/run.py backend/run.py
COPY --chown=node:node backend/tmux_dashboard backend/tmux_dashboard
COPY --from=frontend-build --chown=node:node /build/frontend frontend
COPY --chown=node:node docker/entrypoint.sh /app/entrypoint.sh

ENV DASHBOARD_ENV=prod \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

EXPOSE 4000
ENTRYPOINT ["/app/entrypoint.sh"]
