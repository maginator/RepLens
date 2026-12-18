import { rmSync } from 'node:fs';
import { DATA_DIR } from './playwright.config.js';

export default function teardown() {
  rmSync(DATA_DIR, { recursive: true, force: true });
}
