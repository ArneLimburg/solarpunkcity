# Development container for Solar Punk City with Claude Code.
# The Node major version follows .nvmrc (keep both in step).
FROM node:22-bookworm

ARG PLAYWRIGHT_VERSION=1.65.1
ARG TZ=Europe/Berlin
ENV TZ=$TZ

# Tools for the workflow (git, gh, jq for the format hook) and for the firewall
RUN apt-get update && apt-get install -y --no-install-recommends \
    aggregate \
    dnsutils \
    gh \
    git \
    ipset \
    iproute2 \
    iptables \
    jq \
    less \
    procps \
    sudo \
    vim \
  && rm -rf /var/lib/apt/lists/*

# System libraries of Chromium for the Playwright e2e tests; the browser itself is
# installed per workspace after `npm ci` (postCreateCommand), matching package-lock.json
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install-deps chromium \
  && rm -rf /var/lib/apt/lists/*

# Claude Code
RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force

# Directories mounted as volumes must belong to the user before the volume is created
RUN mkdir -p /home/node/.claude /commandhistory /workspace/node_modules /home/node/.cache/ms-playwright \
  && chown -R node:node /home/node/.claude /commandhistory /workspace /home/node/.cache \
  && echo 'export PROMPT_COMMAND="history -a" HISTFILE=/commandhistory/.bash_history' >> /home/node/.bashrc

# The node user may run the firewall script as root and nothing else
COPY init-firewall.sh /usr/local/bin/init-firewall.sh
RUN chmod 755 /usr/local/bin/init-firewall.sh \
  && echo "node ALL=(root) NOPASSWD: /usr/local/bin/init-firewall.sh" > /etc/sudoers.d/node-firewall \
  && chmod 0440 /etc/sudoers.d/node-firewall

USER node
WORKDIR /workspace
ENV DEVCONTAINER=true
