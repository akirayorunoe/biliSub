// Copies ffmpeg.wasm into vendor/ (MV3 forbids loading remote code, so it must ship inside the extension).
// @ffmpeg/ffmpeg: MIT. @ffmpeg/core: GPL-2.0-or-later (includes x264 + libass).
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const out = new URL('vendor/ffmpeg/', root);
const ffmpegDist = new URL('node_modules/@ffmpeg/ffmpeg/dist/esm/', root);
const coreDist = new URL('node_modules/@ffmpeg/core/dist/esm/', root);
if (!existsSync(ffmpegDist) || !existsSync(coreDist)) {
  console.error('Run `npm install` first');
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL('ffmpeg/', out), { recursive: true });
mkdirSync(new URL('core/', out), { recursive: true });
for (const f of ['index.js', 'classes.js', 'const.js', 'errors.js', 'utils.js', 'types.js', 'worker.js', 'empty.mjs']) {
  cpSync(new URL(f, ffmpegDist), new URL(`ffmpeg/${f}`, out));
}
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) cpSync(new URL(f, coreDist), new URL(`core/${f}`, out));
// Licenses: see README (ffmpeg.wasm MIT, ffmpeg-core GPL-2.0-or-later)
console.log('ffmpeg.wasm vendored into vendor/ffmpeg');
