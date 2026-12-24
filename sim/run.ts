// Run a setup of setups.js on the GPU:  bun run.ts <setup> [key=value ...]   (values override the setup's fields)
// Writes ../assets/sim/<name>/f_NNN.bin (the channels in `keep`, interleaved bytes) and meta.json.
import { chromium } from '../app/node_modules/playwright-core';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
const name = process.argv[2]!, over = Object.fromEntries(process.argv.slice(3).map((a) => { const [k, v] = a.split('='); return [k!, JSON.parse(v!)]; }));
const dir = `${import.meta.dir}/../assets/sim/${over.out ?? name}`;
const meta: any = { name, over, frames: [] };
const t0 = Date.now(), say = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`);
if (existsSync(dir)) rmSync(dir, { recursive: true }); mkdirSync(dir, { recursive: true });
const srv = Bun.serve({ port: 0, maxRequestBodySize: 1 << 30, async fetch(q) {
  const u = new URL(q.url);
  if (q.method === 'POST') {
    const a = new Uint8Array(await q.arrayBuffer()), keep: number[] = JSON.parse(u.searchParams.get('keep')!), k = +u.searchParams.get('k')!, m = a.length / 4;
    const o = new Uint8Array(m * keep.length); keep.forEach((ch, j) => { for (let i = 0; i < m; i++) o[i * keep.length + j] = a[i * 4 + ch]!; });
    writeFileSync(`${dir}/f_${String(k).padStart(3, '0')}.bin`, o);
    meta.frames[k] = +u.searchParams.get('t')!; meta.dims = JSON.parse(u.searchParams.get('dims')!); meta.channels = keep.length; return new Response('ok');
  }
  if (u.pathname.endsWith('.js')) return new Response(Bun.file(`${import.meta.dir}${u.pathname}`), { headers: { 'content-type': 'text/javascript' } });
  return new Response('<!doctype html><title>gas</title>', { headers: { 'content-type': 'text/html' } });
} });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
try {
  const p = await b.newPage(); p.on('console', (m) => { if (!/powerPreference/.test(m.text())) say(m.text()); }); p.on('pageerror', (e) => say('PAGE ERROR ' + e.message));
  await p.goto(`http://localhost:${srv.port}/`);
  const extra = await p.evaluate(async ({ name, over }) => {
    const { run } = await import('/gas.js' as any), { setups } = await import('/setups.js' as any);
    const c = setups[name](over); if (over.maxSnaps) c.snaps = c.snaps.slice(0, over.maxSnaps);
    await run(c, (k: number, t: number, a: Uint8Array, dims: number[]) => fetch(`/?k=${k}&t=${t}&keep=${JSON.stringify(c.keep ?? [0, 1])}&dims=${JSON.stringify(dims)}`, { method: 'POST', body: a }), (s: string) => console.log(s));
    return { L: c.L, note: c.note, range: c.range };
  }, { name, over });
  Object.assign(meta, extra); writeFileSync(`${dir}/meta.json`, JSON.stringify(meta)); say(`wrote ${meta.frames.length} frames ${meta.dims} x${meta.channels} to ${dir}`);
} catch (e) { say('FAILED ' + String((e as Error).message).slice(0, 1500)); process.exitCode = 1; } finally { await b.close(); srv.stop(true); }
