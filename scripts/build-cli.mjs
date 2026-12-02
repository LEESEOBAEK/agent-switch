import { build } from 'esbuild';
import { chmod } from 'node:fs/promises';
import { resolve } from 'node:path';

const outfile = resolve('dist-cli/agent-switch.mjs');

await build({
  entryPoints: [resolve('bin/agent-switch.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: false,
  logLevel: 'info',
});

if (process.platform !== 'win32') {
  await chmod(outfile, 0o755);
}
