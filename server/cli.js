import { join } from 'node:path';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { resetPassword } from './auth.js';

const [command] = process.argv.slice(2);
if (command !== 'reset-password') {
  console.error('Verwendung: node server/cli.js reset-password');
  process.exit(1);
}

let db;
try {
  db = openDatabase(join(loadConfig().dataDir, 'replens.db'));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const code = resetPassword(db);
db.close();
console.log(`Neuer Einrichtungscode: ${code}`);
