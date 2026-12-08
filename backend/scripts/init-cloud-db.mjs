import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbDir = path.resolve(__dirname, "../../database");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("ERROR: Set DATABASE_URL first. Example (CMD):");
  console.error('  set "DATABASE_URL=postgresql://user:pass@host:5432/dbname?sslmode=require"');
  console.error("  npm run db:init-cloud");
  process.exit(1);
}

const isLocal = /@(localhost|127\.0\.0\.1|db)(:|\/)/i.test(databaseUrl);
const client = new pg.Client({
  connectionString: databaseUrl,
  ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
});

function sanitizeSchemaSql(sql) {
  return sql
    .replace(/^\\(un)?restrict\b.*$/gm, "-- stripped psql restrict directive")
    .replace(/^SET transaction_timeout = 0;$/gm, "-- stripped PG17+ transaction_timeout");
}

async function main() {
  await client.connect();
  console.log("Connected to cloud PostgreSQL.");

  const files = [
    { name: "schema.sql", transform: sanitizeSchemaSql },
    { name: "defaults.sql", transform: (s) => s },
    { name: "seed.sql", transform: (s) => s },
  ];

  for (const file of files) {
    const fullPath = path.join(dbDir, file.name);
    const raw = fs.readFileSync(fullPath, "utf8");
    const sql = file.transform(raw);
    console.log(`Loading ${file.name}...`);
    await client.query("SET search_path TO public;");
    await client.query(sql);
    console.log(`Loaded ${file.name} successfully.`);
  }

  console.log("All database files loaded! Demo accounts password: Test@1234");
}

main()
  .catch((err) => {
    console.error("Failed to initialize cloud database:", err);
    process.exit(1);
  })
  .finally(async () => {
    await client.end().catch(() => {});
  });
