# Use ReelTaste from an AI assistant

The MCP server lets an assistant use ReelTaste through four tools. It runs on your machine and talks over stdin and stdout.

| Tool | What it does |
|---|---|
| `search_by_vibe` | Finds films from a description |
| `director_filmography` | Lists a director's films with average ratings |
| `recommend_for_me` | Recommends films, with the reason for each |
| `log_watch` | Adds a viewing to your diary, with the same rules as the app |

If a title or name matches several films or directors, the tools return the options. `log_watch` saves nothing unless exactly one film matches.

## Try it with MCP Inspector on Windows

1. Set up [local development](../README.md#development). The server runs on your machine, not in Docker.
2. Register in the app, then set `REELTASTE_USERNAME` in `.env` to that username. The server acts as this user, with no password, so only run it on your own machine.
3. Start the database: `docker compose up -d --wait`
4. In PowerShell, open the Inspector. It needs Node.js 24.22.1+ or 26.12.1+:

   ```powershell
   cd backend
   npx.cmd @modelcontextprotocol/inspector npm.cmd run --silent mcp
   ```

5. In the page that opens, turn on the switch next to `npm.cmd` to connect, then open **Tools**, pick one and press **Execute Tool**. `log_watch` writes to your real diary.

`--silent` matters: without it, npm prints a header to stdout, which is reserved for the protocol. Press Ctrl+C to stop.
