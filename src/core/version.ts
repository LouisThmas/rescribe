import { readFileSync } from 'node:fs';

interface PackageManifest {
  version?: unknown;
}

const manifest = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as PackageManifest;

/** Package version, read from package.json so there is a single source. */
export const VERSION = typeof manifest.version === 'string' ? manifest.version : '0.0.0';
