import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { createVault, loadSecretKey } from './vault.js';
import { buildApp } from './app.js';
import { prepareSetupCode } from './auth.js';
import { ensureSelfSigned } from './tls.js';

async function loadHttps(config) {
  if (config.tls.mode === 'off') return null;
  const files =
    config.tls.mode === 'file'
      ? { cert: config.tls.cert, key: config.tls.key }
      : await ensureSelfSigned({
          dir: join(config.dataDir, 'tls'),
          hosts: config.tls.hosts.length ? config.tls.hosts : ['localhost'],
        });
  return { cert: readFileSync(files.cert), key: readFileSync(files.key) };
}

// Starts RepLens. webRoot: the built interface, dist/web unless a caller (e2e/serve.mjs) names
// another build.
export async function main({ webRoot = fileURLToPath(new URL('../dist/web', import.meta.url)) } = {}) {
  let config;
  let db;
  let app;
  try {
    config = loadConfig();
    db = openDatabase(join(config.dataDir, 'replens.db'));
    const vault = createVault(loadSecretKey({ env: config.secretKey, dataDir: config.dataDir }));
    app = await buildApp({ config, db, vault, webRoot, https: await loadHttps(config) });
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
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
