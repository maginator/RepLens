import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createVault, loadSecretKey } from './vault.js';
import { buildApp } from './app.js';
import { prepareSetupCode } from './auth.js';

let config;
let db;
let app;
try {
  config = loadConfig();
  db = openDatabase(join(config.dataDir, 'replens.db'));
  const vault = createVault(loadSecretKey({ env: config.secretKey, dataDir: config.dataDir }));
  app = await buildApp({ config, db, vault, webRoot: fileURLToPath(new URL('../dist/web', import.meta.url)) });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

prepareSetupCode(db, config, app.log);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(
    error.code === 'EADDRINUSE' ? `Port ${config.port} ist belegt. Wähle mit REPLENS_PORT einen anderen.` : error.message,
  );
  db.close();
  process.exit(1);
}
