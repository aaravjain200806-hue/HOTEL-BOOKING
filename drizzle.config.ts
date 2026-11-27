import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://meridian:meridian_dev_password@127.0.0.1:5432/meridian_stays",
  },
  verbose: true,
  strict: true,
});
