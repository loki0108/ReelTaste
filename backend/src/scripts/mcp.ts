import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { config } from "../config.ts";
import { createPool } from "../db.ts";
import { embedLocally } from "../embedder.ts";
import { buildMcpServer, findUserId } from "../mcp.ts";

// stdout carries the protocol, so a stray log there would break the connection
console.log = console.error;
console.info = console.error;

const pool = createPool(config.databaseUrl);

try {
  const userId = await findUserId(pool, process.env.REELTASTE_USERNAME);
  serveStdio(() => buildMcpServer(pool, embedLocally, userId), {
    onerror: (err) => console.error(err.message),
  });
  console.error("ReelTaste MCP server is ready");

  // The client closes stdin when it is done with the server
  process.stdin.once("end", () => void pool.end());
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
  await pool.end();
}
