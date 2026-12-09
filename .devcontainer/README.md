# Dev container

A Linux container with Node (as in `.nvmrc`), Claude Code, `gh`, `jq` and Chromium with its system
libraries for the Playwright tests. Outbound traffic is limited to an allowlist (npm, GitHub,
Anthropic, Playwright downloads, VS Code), so Claude Code can run with fewer permission prompts,
e.g. `claude --dangerously-skip-permissions`, without reaching arbitrary hosts. The firewall does
not protect against everything: what Claude can reach (GitHub, the mounted repository, your
credentials in the container) it can still change or leak.

## Start

- VS Code: "Dev Containers: Reopen in Container".
- CLI (`npm i -g @devcontainers/cli`):

  ```bash
  devcontainer up --workspace-folder .
  devcontainer exec --workspace-folder . claude
  ```

The first start runs `npm ci` and `npx playwright install chromium`; every start sets up the
firewall.

## Notes

- Log in once with `claude` (`/login`); the login lives in the volume
  `solarpunkcity-claude-config` and survives rebuilds.
- `node_modules` and the Playwright browsers live in volumes, so the host's (macOS) `node_modules`
  stay untouched. Run `npm ci` in the container after a dependency change.
- `gh` uses `GH_TOKEN` from the host environment if set (or `gh auth login` in the container).
  `git push` over SSH works with the SSH agent that VS Code forwards.
- The dev server listens on port 5173 (forwarded by VS Code).
- GitHub Codespaces starts without the firewall: it reaches the container through relay tunnels
  that the allowlist would cut off. Codespaces runs in its own VM.
- `SOLARPUNK_FIREWALL=off` in the host environment skips the firewall; another host is allowed by
  adding it to `ALLOWED_DOMAINS` in `init-firewall.sh` and rebuilding.
- Bump `PLAYWRIGHT_VERSION` in the `Dockerfile` together with `@playwright/test`, and the Node
  image together with `.nvmrc`.
