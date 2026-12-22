import { readFile, writeFile } from 'node:fs/promises';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const [html, css, engine, app] = await Promise.all([
  read('index.html'), read('src/styles.css'), read('src/analytics.mjs'), read('src/app.mjs'),
]);
const script = engine.replace(/^export /gm, '') + '\n' + app.replace(/^import .*?;\n/, '');
const output = html
  .replace('<link rel="stylesheet" href="./src/styles.css">', `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="./src/app.mjs"></script>', '')
  .replace('</body>', `<script>\n${script.replace(/<\/script/gi, '<\\/script')}\n</script>\n</body>`);
await writeFile(new URL('prototype.html', import.meta.url), output);
