// Starts the server with the e2e build from dist/e2e (scripted pose), never dist/web.
import { fileURLToPath } from 'node:url';
import { main } from '../server/index.js';

await main({ webRoot: fileURLToPath(new URL('../dist/e2e', import.meta.url)) });
