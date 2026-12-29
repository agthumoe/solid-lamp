# MCP configuration templates

Copy one to the path below and edit it. The active files are git-ignored, so nothing here connects a server by itself.

| Template                                                   | Copy to                              | Client                                  |
| ---------------------------------------------------------- | ------------------------------------ | --------------------------------------- |
| [claude.mcp.json](claude.mcp.json)                         | `.mcp.json`                          | Claude Code                             |
| [codex.config.toml](codex.config.toml)                     | `.codex/config.toml`                 | Codex (trusted project)                 |
| [gemini.settings.json](gemini.settings.json)               | `.gemini/settings.json`              | Gemini CLI                              |
| [antigravity.mcp_config.json](antigravity.mcp_config.json) | `.agents/mcp_config.json`            | Antigravity CLI                         |
| [local-model-brain.mcp.json](local-model-brain.mcp.json)   | The local client's own configuration | An agent that runs only on local Ollama |

Rules:

- **Never add `aetherion-brain` to a cloud-backed client.** Its results contain private notes, and the client sends its whole context to a provider. The brain template is only for an agent whose model is local.
- Review a server's code, pin its version and record why it is needed before you connect it.
- Pass secrets by environment variable name. Do not write a value into any of these files. Antigravity documents no variable expansion, so do not use it with a server that needs a secret.
- Prefer read-only servers and the narrowest token. Do not reuse personal connectors that can send mail or messages.
- Claude Code asks before it uses a project server in an interactive session, but `claude -p` loads project servers without asking.

The commands assume the repository root as the working directory. These templates were written from each vendor's documentation on 2026-12-28; they have not been connected to a live client.
