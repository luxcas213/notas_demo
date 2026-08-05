// `dotenv/config` only loads `.env`; our secrets live in `.env.local`
// (the convention Next.js and the Vercel CLI already use here).
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: ".env.local" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // The CLI (migrate/db push/studio) needs the *direct* (non-pooled)
    // connection. The app itself uses the pooled DATABASE_URL at runtime,
    // via the adapter in src/lib/prisma.ts.
    url: process.env["DIRECT_URL"],
    shadowDatabaseUrl: process.env["SHADOW_DATABASE_URL"],
  },
});
