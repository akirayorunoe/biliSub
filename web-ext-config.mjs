// Config for Mozilla web-ext (lint / build / run / sign). Auto-discovered by web-ext.
export default {
  ignoreFiles: [
    'docs',
    'tests',
    'scripts',
    '.github',
    'node_modules',
    'package.json',
    'package-lock.json',
    'web-ext-config.mjs',
    '*.md',
    '.editorconfig',
  ],
  build: { overwriteDest: true },
  run: { startUrl: ['https://www.bilibili.com/video/BV18g1MzqEQa/'] },
};
