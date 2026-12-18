import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmod, mkdir, rename, rm, access } from 'node:fs/promises';
import { join } from 'node:path';
import { isIP } from 'node:net';

const execFileAsync = promisify(execFile);

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function altNames(hosts) {
  return hosts.map((host) => `${isIP(host) ? 'IP' : 'DNS'}:${host}`).join(',');
}

// Creates a self-signed certificate in dir, or reuses the one that is already there.
// The files are written under temporary names and renamed, so a failed run leaves nothing half-written.
export async function ensureSelfSigned({ dir, hosts, run = execFileAsync }) {
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  if ((await exists(cert)) && (await exists(key))) return { cert, key };

  await mkdir(dir, { recursive: true });
  const tmpCert = join(dir, 'cert.pem.tmp');
  const tmpKey = join(dir, 'key.pem.tmp');
  try {
    await run('openssl', [
      'req', '-x509',
      '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
      '-nodes', '-days', '825',
      '-subj', '/CN=RepLens',
      '-addext', `subjectAltName=${altNames(hosts)}`,
      '-keyout', tmpKey,
      '-out', tmpCert,
    ]);
    await chmod(tmpKey, 0o600);
    await rename(tmpKey, key);
    await rename(tmpCert, cert);
  } catch (error) {
    await rm(tmpKey, { force: true });
    await rm(tmpCert, { force: true });
    throw new Error(`Das selbst signierte Zertifikat konnte nicht erstellt werden (openssl): ${error.message}`);
  }
  return { cert, key };
}
