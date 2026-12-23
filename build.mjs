import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as esbuild from 'esbuild';
import { compile } from 'tailwindcss';

const require = createRequire(import.meta.url);
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
mkdirSync('public/assets', { recursive: true });

const twRoot = dirname(require.resolve('tailwindcss/package.json'));
const compiler = await compile(readFileSync('src/client/styles.css', 'utf8'), {
  base: process.cwd(),
  loadStylesheet: async (id, base) => {
    const path = id === 'tailwindcss' ? join(twRoot, 'index.css') : join(base, id);
    return { path, base: dirname(path), content: readFileSync(path, 'utf8') };
  },
});
const candidates = new Set(files('src/client').filter((f) => f.endsWith('.tsx')).flatMap((f) => readFileSync(f, 'utf8').split(/[\s"'`;{}<>]+/)));
writeFileSync('public/assets/app.css', compiler.build([...candidates]));

await esbuild.build({
  entryPoints: ['src/client/main.tsx'], outfile: 'public/assets/app.js', bundle: true, minify: true,
  jsx: 'automatic', format: 'esm', target: 'es2022', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
});
await esbuild.build({
  entryPoints: ['src/server/index.ts', 'src/server/seed.ts'], outdir: 'dist', bundle: true, platform: 'node',
  format: 'esm', target: 'node22', logLevel: 'warning',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
console.log('Build complete');
