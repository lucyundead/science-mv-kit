// Bundle the four observatories and their GLBs for file:// preview without a server.
import { resolve } from 'node:path';

const app = resolve(import.meta.dir, '..');
const read = (name: string) => Bun.file(resolve(app, name)).text();
const build = await Bun.build({
  entrypoints: [resolve(app, 'src/models.ts')], target: 'browser', minify: true,
});
if (!build.success) throw new AggregateError(build.logs, 'Model preview build failed');
let code = await build.outputs[0]!.text();
const urls = new Set(code.match(/\/assets\/model\/[\w-]+\.glb/g));
if (urls.size !== 5) throw new Error('Expected five GLBs in the model preview');
for (const url of urls) {
  const data = await Bun.file(resolve(app, '..' + url)).arrayBuffer();
  code = code.replaceAll(url, 'data:model/gltf-binary;base64,' + Buffer.from(data).toString('base64'));
}
const notices = await Promise.all(['../LICENSE', '../LICENSE-pdoom-engine', 'node_modules/three/LICENSE'].map(read));
const html = (await read('models.html')).replace('<script type="module" src="/src/models.ts"></script>', () =>
  '<!--\n' + notices.join('\n') + '\n-->\n<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>');
const dest = resolve(app, '../out/observatories.html');
console.log(dest, await Bun.write(dest, html), 'bytes');
