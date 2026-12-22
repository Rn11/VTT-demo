import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Plugin } from 'vite';

const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const PREFIX = 'pdfjs/';

/** Ersatzschriften und die JS-Dekoder für JPEG 2000 und JBIG2, samt Lizenztexten. */
const files = (['standard_fonts', 'wasm'] as const).flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter(
      (f) =>
        dir === 'standard_fonts' ||
        f.endsWith('_nowasm_fallback.js') ||
        /^LICENSE_(PDFJS_)?(JBIG2|OPENJPEG)$/.test(f),
    )
    .map((f) => `${dir}/${f}`),
);

/** Legt Dateien, die pdf.js zur Laufzeit nachlädt, unter `/pdfjs/` ab (statt von einem CDN). */
export function pdfjsFiles(): Plugin {
  return {
    name: 'vtt-pdfjs-files',
    generateBundle() {
      for (const f of files)
        this.emitFile({
          type: 'asset',
          fileName: PREFIX + f,
          source: fs.readFileSync(path.join(root, f)),
        });
    },
    configureServer(server) {
      server.middlewares.use(`/${PREFIX}`, (req, res, next) => {
        const f = (req.url ?? '').replace(/^\//, '').replace(/\?.*$/, '');
        if (!files.includes(f)) return next();
        if (f.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        fs.createReadStream(path.join(root, f)).pipe(res);
      });
    },
  };
}
