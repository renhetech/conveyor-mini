import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entryFile = path.resolve(rootDir, 'src/mp/core-entry.ts');
const outDir = path.resolve(rootDir, 'miniprogram/utils');
const outFile = path.resolve(outDir, 'core.js');

async function main() {
  fs.mkdirSync(outDir, { recursive: true });

  await build({
    configFile: false,
    root: rootDir,
    publicDir: false,
    logLevel: 'warn',
    build: {
      target: 'es2020',
      outDir,
      emptyOutDir: false,
      minify: true,
      sourcemap: false,
      lib: {
        entry: entryFile,
        formats: ['cjs'],
        fileName: () => 'core.js',
      },
      rolldownOptions: {
        output: {
          exports: 'named',
        },
      },
    },
  });

  if (!fs.existsSync(outFile)) {
    throw new Error(`Expected Mini Program bundle at ${outFile}`);
  }

  const code = fs.readFileSync(outFile, 'utf8');
  const bytes = Buffer.byteLength(code, 'utf8');
  const kb = (bytes / 1024).toFixed(2);

  // Sanity guard: ensure document/window references are guarded (supports both raw & minified `typeof x<"u"` forms).
  const hasDocGuard = /typeof\s+document\s*(?:[!=]==?\s*["'`]undefined["'`]|<\s*["'`]u["'`])/.test(code);
  const hasWinGuard = /typeof\s+window\s*(?:[!=]==?\s*["'`]undefined["'`]|<\s*["'`]u["'`])/.test(code);

  if (code.includes('document.createElement') && !hasDocGuard) {
    throw new Error('Unguarded document.createElement found in miniprogram/utils/core.js');
  }
  if ((code.includes('window.innerWidth') || code.includes('window.devicePixelRatio')) && !hasWinGuard) {
    throw new Error('Unguarded window.* reference found in miniprogram/utils/core.js');
  }

  console.log(`[build:mp] built miniprogram/utils/core.js (${kb} KB / ${bytes} bytes)`);
}

main().catch((err) => {
  console.error('[build:mp] failed:', err);
  process.exit(1);
});
