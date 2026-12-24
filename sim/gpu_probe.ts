// Does headless Edge give us WebGPU compute on this GPU, and how fast is a 3D stencil?
import { chromium } from '../app/node_modules/playwright-core';
const srv = Bun.serve({ port: 0, fetch: () => new Response('<!doctype html><title>gpu</title>', { headers: { 'content-type': 'text/html' } }) });
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-features=WebGPU'] });
const p = await b.newPage(); p.on('console', (m) => console.log('[page]', m.text()));
await p.goto(`http://localhost:${srv.port}/`);
console.log(JSON.stringify(await p.evaluate(async () => {
  if (!navigator.gpu) return { gpu: false };
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!a) return { adapter: false };
  const L = a.limits, info = (a as any).info ?? {};
  const dev = await a.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize, maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage, maxComputeInvocationsPerWorkgroup: L.maxComputeInvocationsPerWorkgroup } });
  const N = 256, mk = () => dev.createBuffer({ size: N ** 3 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const A = mk(), B = mk();
  const mod = dev.createShaderModule({ code: `@group(0) @binding(0) var<storage,read> a: array<f32>; @group(0) @binding(1) var<storage,read_write> b: array<f32>;
    const N = ${N}u; fn id(i:u32,j:u32,k:u32)->u32 { return (i%N) + N*((j%N) + N*(k%N)); }
    @compute @workgroup_size(8,8,4) fn main(@builtin(global_invocation_id) g: vec3u) { let i=g.x; let j=g.y; let k=g.z;
      b[id(i,j,k)] = a[id(i,j,k)] + 0.1*(a[id(i+1,j,k)]+a[id(i+N-1,j,k)]+a[id(i,j+1,k)]+a[id(i,j+N-1,k)]+a[id(i,j,k+1)]+a[id(i,j,k+N-1)]-6.0*a[id(i,j,k)]); }` });
  const pl = dev.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const bg = (x: GPUBuffer, y: GPUBuffer) => dev.createBindGroup({ layout: pl.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: x } }, { binding: 1, resource: { buffer: y } }] });
  const g0 = bg(A, B), g1 = bg(B, A); const t0 = performance.now(); const n = 200;
  for (let s = 0; s < n; s++) { const e = dev.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(pl); c.setBindGroup(0, s % 2 ? g1 : g0); c.dispatchWorkgroups(N / 8, N / 8, N / 4); c.end(); dev.queue.submit([e.finish()]); }
  await dev.queue.onSubmittedWorkDone(); const dt = (performance.now() - t0) / 1000;
  return { vendor: info.vendor, arch: info.architecture, desc: info.description, f16: a.features.has('shader-f16'), maxBind: L.maxStorageBufferBindingSize, maxBuf: L.maxBufferSize, nbuf: L.maxStorageBuffersPerShaderStage, wg: L.maxComputeInvocationsPerWorkgroup, stencil_Mcells_per_s: Math.round(n * N ** 3 / dt / 1e6) };
})));
await b.close(); srv.stop();
