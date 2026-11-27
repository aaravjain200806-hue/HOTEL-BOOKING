import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "node:path";
import { db, pool } from "./index";

async function main() {
  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  console.log(`[db:migrate] Applying migrations from ${migrationsFolder}...`);
  await migrate(db, { migrationsFolder });
  console.log("[db:migrate] Migrations applied successfully.");
  await pool.end();
}

main().catch(async (err) => {
  console.error("[db:migrate] Migration failed:", err);
  await pool.end().catch(() => {});
  process.exit(1);
});
