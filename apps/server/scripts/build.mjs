// Empacota o servidor (incluindo @novera/shared, que é TS fonte) em dist/index.js.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  sourcemap: true,
  // Prisma carrega binários próprios; fica fora do bundle.
  external: ['@prisma/client', '.prisma/client'],
  // Dependências CommonJS que usam require() de módulos nativos do Node.
  banner: { js: "import { createRequire as __nvRequire } from 'node:module'; const require = __nvRequire(import.meta.url);" },
  logLevel: 'info',
});
