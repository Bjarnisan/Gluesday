// Exit code 0 when node_modules holds what package-lock.json asks for, 1 when `npm ci` is needed (nothing installed yet, or an
// update that needs other packages). start.ps1 asks this before a build. File dates cannot tell: every checkout changes them.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..');
const { packages } = JSON.parse(readFileSync(join(app, 'package-lock.json'), 'utf8'));
for (const [path, p] of Object.entries(packages)) {
  if (!path || p.link) continue;
  const file = join(app, path, 'package.json');
  // (an optional one may be for another kind of computer; the one for this Node's computer must be there: node_modules installed by
  // an ARM64 Node has no x64 part of the build tool, and an x64 Node cannot build with it)
  if (!existsSync(file)) {
    const mine = p.os?.includes(process.platform) && p.cpu?.includes(process.arch) && !p.libc;
    if ((p.optional || p.devOptional || p.peer) && !mine) continue;
    console.log(mine ? `missing: ${path}, the part for this computer (${process.platform} ${process.arch}, Node ${process.execPath}): node_modules was installed by another Node` : `missing: ${path}`);
    process.exit(1);
  }
  const have = JSON.parse(readFileSync(file, 'utf8')).version;
  if (have !== p.version) {
    console.log(`${path}: ${have} instead of ${p.version}`);
    process.exit(1);
  }
}
