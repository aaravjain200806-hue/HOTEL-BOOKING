import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dataDir =
  process.env.PG_LOCAL_DATA_DIR ||
  path.join(
    process.env.LOCALAPPDATA || os.tmpdir(),
    "meridian-stays",
    "pgdata"
  );

const dbName = "meridian_stays";
const port = Number(process.env.PG_LOCAL_PORT || 5432);
const user = process.env.PG_LOCAL_USER || "meridian";
const password = process.env.PG_LOCAL_PASSWORD || "meridian_dev_password";

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });
  const pgVersionFile = path.join(dataDir, "PG_VERSION");
  const alreadyInitialized = fs.existsSync(pgVersionFile);

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent: true,
    authMethod: "scram-sha-256",
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });

  if (!alreadyInitialized) {
    console.log(`[pg-local] Initializing PostgreSQL cluster in ${dataDir}...`);
    await pg.initialise();
  }

  console.log(`[pg-local] Starting PostgreSQL on 127.0.0.1:${port}...`);
  await pg.start();

  try {
    await pg.createDatabase(dbName);
    console.log(`[pg-local] Created database "${dbName}".`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("already exists")) {
      throw err;
    }
  }

  console.log(`[pg-local] PostgreSQL ready at postgresql://${user}:****@127.0.0.1:${port}/${dbName}`);

  const shutdown = async () => {
    console.log("\n[pg-local] Stopping PostgreSQL...");
    await pg.stop();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Keep daemon alive
  setInterval(() => {}, 60_000);
}

main().catch((err) => {
  console.error("[pg-local] Failed to start PostgreSQL:", err);
  process.exit(1);
});
