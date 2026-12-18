import { rmSync } from 'node:fs';
import { DATA_DIR, INSECURE_DATA_DIR } from './playwright.config.js';

export default function teardown() {
  rmSync(DATA_DIR, { recursive: true, force: true });
  rmSync(INSECURE_DATA_DIR, { recursive: true, force: true });
}
