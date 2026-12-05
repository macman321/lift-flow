// Rebuild dist/ whenever src/ changes and serve the demo.
//   npm run dev      then open http://localhost:5173/demo/
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildAll } from './build.mjs';
import { serve } from './serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || process.env.PORT || 5173);

await buildAll();
await serve(port);
console.log(`lift-flow demo: http://localhost:${port}/demo/  (rebuilding on change)`);

let timer;
watch(path.join(root, 'src'), { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      await buildAll();
      console.log(`[${new Date().toLocaleTimeString()}] rebuilt`);
    } catch (error) {
      console.error(error.message);
    }
  }, 80);
});
