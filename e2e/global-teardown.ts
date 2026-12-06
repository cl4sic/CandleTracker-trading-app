import fs from 'node:fs';

export default async function globalTeardown(): Promise<void> {
  const dbDir = process.env.CANDLETRACKER_E2E_DB_DIR;
  if (dbDir && fs.existsSync(dbDir)) {
    fs.rmSync(dbDir, { recursive: true, force: true });
  }
}
