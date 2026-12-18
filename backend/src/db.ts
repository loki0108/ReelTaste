import pg from "pg";

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 3000 });

  // Without this handler, a dropped idle connection would crash the process
  pool.on("error", (err) => {
    console.error("Idle database connection failed:", err.message);
  });

  return pool;
}