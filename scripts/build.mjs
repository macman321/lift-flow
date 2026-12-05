// Bundle src/ into dist/lift-flow.js (one ES module) and copy the stylesheet.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

export async function buildAll() {
  await mkdir(path.join(root, 'dist'), { recursive: true });
  await build({
    entryPoints: [path.join(root, 'src/index.js')],
    outfile: path.join(root, 'dist/lift-flow.js'),
    bundle: true,
    format: 'esm',
    target: 'es2020',
    legalComments: 'none',
    banner: { js: `/*! lift-flow ${pkg.version} | MIT License | lift, flow, hand off */` },
  });
  await copyFile(path.join(root, 'src/lift-flow.css'), path.join(root, 'dist/lift-flow.css'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildAll();
  for (const file of ['dist/lift-flow.js', 'dist/lift-flow.css']) {
    const { size } = await stat(path.join(root, file));
    console.log(`${file}  ${(size / 1024).toFixed(1)} kB`);
  }
}
