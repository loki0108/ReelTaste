import { buildApp } from "./app.ts";
import { config } from "./config.ts";
import { createPool } from "./db.ts";
import { embedLocally } from "./embedder.ts";

const pool = createPool(config.databaseUrl);
const app = buildApp(pool, embedLocally);

app.addHook("onClose", async () => {
  await pool.end();
});

// Finish open requests and close the pool before exiting
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close();
  });
}

await app.listen({ port: config.port, host: "127.0.0.1" });