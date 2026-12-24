// A small compressible gas code on WebGPU, written for this film.
// Finite volume, unsplit, piecewise-linear (MC limiter) + HLLC, two-stage Runge–Kutta, ideal gas or barotropic, one passive
// scalar, optional self-gravity (periodic, FFT), and a source-term hook per setup (gravity, heating, a carbon flame).
// Runs in a headless browser page (see run.ts). Setups are in setups.js.
//   state: U = (rho, rho v), E = (total energy, rho s)
const hex = (x) => (Number.isInteger(x) ? `${x}.0` : `${x}`);

const NOISE = /* wgsl */ `
fn h33(p0: vec3f) -> vec3f { var p = fract(p0 * vec3f(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
fn vnoise(p: vec3f) -> f32 { // gradient noise, about -1..1
  let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let g = h33(i + o + 17.0) * 2.0 - 1.0; let w = mix(1.0 - u, u, o);
    r += dot(g, f - o) * w.x * w.y * w.z;
  }
  return r * 1.6;
}
fn fbm(p0: vec3f, oct: i32) -> f32 { var p = p0; var a = 0.5; var s = 0.0; for (var i = 0; i < oct; i++) { s += a * vnoise(p); p = p * 2.02 + 11.3; a *= 0.5; } return s; }
`;

function stepCode(c) {
  const { nx, ny, nz } = c, dim = nz === 1 ? 2 : 3;
  return /* wgsl */ `
const NX = ${nx}; const NY = ${ny}; const NZ = ${nz}; const DIM = ${dim};
const G = ${hex(c.gamma ?? 5 / 3)}; const ISO = ${!!c.iso}; const RFLOOR = ${hex(c.rfloor ?? 1e-6)}; const PFLOOR = ${hex(c.pfloor ?? 1e-9)};
struct Par { dt: f32, t: f32, dx: f32, stage: f32, a: vec4f, b: vec4f, c: vec4f }
struct W { r: f32, v: vec3f, p: f32, s: f32 }
struct Fl { u: vec4f, e: vec2f }
@group(0) @binding(0) var<storage, read> Ua: array<vec4f>;
@group(0) @binding(1) var<storage, read> Ea: array<vec2f>;
@group(0) @binding(2) var<storage, read> Un: array<vec4f>;
@group(0) @binding(3) var<storage, read> En: array<vec2f>;
@group(0) @binding(4) var<storage, read_write> Uo: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> Eo: array<vec2f>;
@group(0) @binding(6) var<uniform> P: Par;
${c.gravity ? '@group(0) @binding(7) var<storage, read> Phi: array<f32>;' : ''}
${c.table ? '@group(0) @binding(8) var<storage, read> Tab: array<vec4f>;' : ''}
${NOISE}
fn idx(c: vec3i) -> i32 { return c.x + NX * (c.y + NY * c.z); }
fn pos(c: vec3i) -> vec3f { return (vec3f(c) + 0.5 - 0.5 * vec3f(f32(NX), f32(NY), f32(NZ))) * P.dx; }
fn eosP(r: f32) -> f32 { ${c.eos ?? 'return r;'} }
fn eosC2(r: f32) -> f32 { let d = 0.01 * r; return max((eosP(r + d) - eosP(r - d)) / (2.0 * d), 1e-6); }
fn conv(u: vec4f, e: vec2f) -> W {
  let r = max(u.x, RFLOOR); let v = u.yzw / r; var p: f32;
  if (ISO) { p = eosP(r); } else { p = max((G - 1.0) * (e.x - 0.5 * r * dot(v, v)), PFLOOR); }
  return W(r, v, p, e.y / r);
}
${c.common ?? ''}
fn load(c0: vec3i) -> W {
  var c = c0;
  ${c.periodic?.[0] ? 'c.x = (c.x + NX) % NX;' : ''} ${c.periodic?.[1] ? 'c.y = (c.y + NY) % NY;' : ''} ${c.periodic?.[2] ? 'c.z = (c.z + NZ) % NZ;' : ''}
  let q = clamp(c, vec3i(0), vec3i(NX - 1, NY - 1, NZ - 1)); let i = idx(q);
  var w = conv(Ua[i], Ea[i]);
  if (any(q != c)) { ${c.bc ?? ''} }
  ${c.fix ? `w = fixState(w, pos(q));` : ''}
  return w;
}
fn mc(a: f32, b: f32) -> f32 { if (a * b <= 0.0) { return 0.0; } let s = sign(a); return s * min(min(${hex(c.theta ?? 1.8)} * abs(a), ${hex(c.theta ?? 1.8)} * abs(b)), 0.5 * abs(a + b)); }
fn rec(w: W, l: W, r: W, k: f32) -> W {
  var o: W;
  o.r = max(w.r + k * mc(w.r - l.r, r.r - w.r), RFLOOR);
  o.v = vec3f(w.v.x + k * mc(w.v.x - l.v.x, r.v.x - w.v.x), w.v.y + k * mc(w.v.y - l.v.y, r.v.y - w.v.y), w.v.z + k * mc(w.v.z - l.v.z, r.v.z - w.v.z));
  o.p = max(w.p + k * mc(w.p - l.p, r.p - w.p), PFLOOR);
  o.s = w.s + k * mc(w.s - l.s, r.s - w.s);
  if (ISO) { o.p = eosP(o.r); }
  return o;
}
fn cs(w: W) -> f32 { if (ISO) { return sqrt(eosC2(w.r)); } return sqrt(G * w.p / w.r); }
fn riemann(L: W, R: W, d: i32) -> Fl {
  let ul = L.v[d]; let ur = R.v[d]; let cl = cs(L); let cr = cs(R);
  let sl = min(ul - cl, ur - cr); let sr = max(ul + cl, ur + cr);
  var n = vec4f(0.0); n[d + 1] = 1.0;
  let Ul = L.r * vec4f(1.0, L.v); let Ur = R.r * vec4f(1.0, R.v);
  let El = L.p / (G - 1.0) + 0.5 * L.r * dot(L.v, L.v); let Er = R.p / (G - 1.0) + 0.5 * R.r * dot(R.v, R.v);
  let Fl_ = Ul * ul + n * L.p; let Fr_ = Ur * ur + n * R.p;
  if (ISO) {
    let a = min(sl, 0.0); let b = max(sr, 0.0);
    var f = (b * Fl_ - a * Fr_ + a * b * (Ur - Ul)) / max(b - a, 1e-9);
    let up = f.x > 0.0; let vt = select(R.v, L.v, up); let fn_ = f[d + 1];
    f = vec4f(f.x, f.x * vt); f[d + 1] = fn_;
    return Fl(f, vec2f(0.0, f.x * select(R.s, L.s, up)));
  }
  if (sl >= 0.0) { return Fl(Fl_, vec2f((El + L.p) * ul, Fl_.x * L.s)); }
  if (sr <= 0.0) { return Fl(Fr_, vec2f((Er + R.p) * ur, Fr_.x * R.s)); }
  let sm = (R.p - L.p + L.r * ul * (sl - ul) - R.r * ur * (sr - ur)) / (L.r * (sl - ul) - R.r * (sr - ur));
  if (sm >= 0.0) {
    let k = L.r * (sl - ul) / (sl - sm); var us = vec4f(1.0, L.v); us[d + 1] = sm; us *= k;
    let es = k * (El / L.r + (sm - ul) * (sm + L.p / (L.r * (sl - ul))));
    let f = Fl_ + sl * (us - Ul);
    return Fl(f, vec2f((El + L.p) * ul + sl * (es - El), f.x * L.s));
  }
  let k = R.r * (sr - ur) / (sr - sm); var us = vec4f(1.0, R.v); us[d + 1] = sm; us *= k;
  let es = k * (Er / R.r + (sm - ur) * (sm + R.p / (R.r * (sr - ur))));
  let f = Fr_ + sr * (us - Ur);
  return Fl(f, vec2f((Er + R.p) * ur + sr * (es - Er), f.x * R.s));
}
fn face(a: W, b: W, c: W, e: W, d: i32) -> Fl { return riemann(rec(b, a, c, 0.5), rec(c, b, e, -0.5), d); }
struct Src { m: vec3f, e: f32, s: f32 }
fn source(x: vec3f, w: W, lap: f32, c: vec3i) -> Src { ${c.source ?? 'return Src(vec3f(0.0), 0.0, 0.0);'} }
@compute @workgroup_size(8, 8, ${nz === 1 ? 1 : 4})
fn advance(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (c.x >= NX || c.y >= NY || c.z >= NZ) { return; }
  let i = idx(c); let w = load(c);
  var dU = vec4f(0.0); var dE = vec2f(0.0); var lap = 0.0;
  for (var d = 0; d < DIM; d++) {
    var e = vec3i(0); e[d] = 1;
    let m2 = load(c - 2 * e); let m1 = load(c - e); let p1 = load(c + e); let p2 = load(c + 2 * e);
    let fm = face(m2, m1, w, p1, d); let fp = face(m1, w, p1, p2, d);
    dU -= (fp.u - fm.u) / P.dx; dE -= (fp.e - fm.e) / P.dx;
    lap += (p1.s + m1.s - 2.0 * w.s) / (P.dx * P.dx);
  }
  let x = pos(c); let q = source(x, w, lap, c);
  var gacc = vec3f(0.0);
  ${c.gravity ? `gacc = -0.5 / P.dx * vec3f(Phi[idx(vec3i((c.x + 1) % NX, c.y, c.z))] - Phi[idx(vec3i((c.x + NX - 1) % NX, c.y, c.z))],
    Phi[idx(vec3i(c.x, (c.y + 1) % NY, c.z))] - Phi[idx(vec3i(c.x, (c.y + NY - 1) % NY, c.z))],
    Phi[idx(vec3i(c.x, c.y, (c.z + 1) % NZ))] - Phi[idx(vec3i(c.x, c.y, (c.z + NZ - 1) % NZ))]);` : ''}
  dU += vec4f(0.0, q.m + w.r * gacc); dE += vec2f(q.e + w.r * dot(w.v, gacc), q.s);
  var U1 = Ua[i] + P.dt * dU; var E1 = Ea[i] + P.dt * dE;
  if (P.stage > 0.5) { U1 = 0.5 * (Un[i] + U1); E1 = 0.5 * (En[i] + E1); }
  var o = conv(U1, E1);
  ${c.post ?? ''}
  ${c.fix ? 'o = fixState(o, x);' : ''}
  o.v = clamp(o.v, vec3f(-VMAX), vec3f(VMAX));
  Uo[i] = o.r * vec4f(1.0, o.v);
  Eo[i] = vec2f(o.p / (G - 1.0) + 0.5 * o.r * dot(o.v, o.v), o.r * o.s);
}
const VMAX = ${hex(c.vmax ?? 1e4)};`;
}
function initCode(c) {
  return stepCode({ ...c, gravity: false }).split('struct Src')[0] + /* wgsl */ `
fn ic(x: vec3f) -> W { ${c.init} }
@compute @workgroup_size(8, 8, ${c.nz === 1 ? 1 : 4})
fn init(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (c.x >= NX || c.y >= NY || c.z >= NZ) { return; }
  let w = ic(pos(c)); let i = idx(c);
  Uo[i] = w.r * vec4f(1.0, w.v); Eo[i] = vec2f(w.p / (G - 1.0) + 0.5 * w.r * dot(w.v, w.v), w.r * w.s);
}`;
}
/** Largest signal speed sum, by workgroup, into one atomic. */
function speedCode(c) {
  return stepCode({ ...c, gravity: false }).split('struct Src')[0] + /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> smax: atomic<u32>;
var<workgroup> loc: atomic<u32>;
@compute @workgroup_size(8, 8, ${c.nz === 1 ? 1 : 4})
fn speed(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  let c = vec3i(g);
  if (c.x < NX && c.y < NY && c.z < NZ) {
    let i = idx(c); var w = conv(Ua[i], Ea[i]); let a = cs(w);
    let s = abs(w.v.x) + abs(w.v.y) + ${c.nz === 1 ? '2.0 * a' : 'abs(w.v.z) + 3.0 * a'};
    if (s < 1e9) { atomicMax(&loc, bitcast<u32>(s)); }
  }
  workgroupBarrier();
  if (li == 0u) { atomicMax(&smax, atomicLoad(&loc)); }
}`;
}
/** State -> 4 bytes per output cell (box average over f^3 cells). */
function encodeCode(c) {
  const f = c.down ?? 1;
  return stepCode({ ...c, gravity: false }).split('struct Src')[0] + /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> Out: array<u32>;
fn enc(w: W, x: vec3f, c: vec3i) -> vec4f { ${c.encode} }
@compute @workgroup_size(4, 4, ${c.nz === 1 ? 1 : 4})
fn encode(@builtin(global_invocation_id) g: vec3u) {
  const F = ${f}; const OX = NX / F; const OY = NY / F; const OZ = max(1, NZ / F);
  let o = vec3i(g); if (o.x >= OX || o.y >= OY || o.z >= OZ) { return; }
  var s = vec4f(0.0); var n = 0.0;
  for (var k = 0; k < min(F, NZ); k++) { for (var j = 0; j < F; j++) { for (var i = 0; i < F; i++) {
    let c = o * F + vec3i(i, j, k); let q = idx(c); s += enc(conv(Ua[q], Ea[q]), pos(c), c); n += 1.0;
  } } }
  Out[o.x + OX * (o.y + OY * o.z)] = pack4x8unorm(clamp(s / n, vec4f(0.0), vec4f(1.0)));
}`;
}
/** Periodic Poisson solver: 1D FFTs of whole lines in workgroup memory, along x, y, z, then 1/k², then back. */
function fftCode(n) {
  const lg = Math.log2(n), WG = 64;
  return /* wgsl */ `
const N = ${n}; const LG = ${lg}; const TAU = 6.283185307179586;
struct FP { axis: u32, inv: f32, g: f32, mean: f32 }
@group(0) @binding(0) var<storage, read_write> A: array<vec2f>;
@group(0) @binding(1) var<uniform> F: FP;
@group(0) @binding(2) var<storage, read> U: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> Phi: array<f32>;
var<workgroup> X: array<array<vec2f, ${n}>, 2>;
fn at(line: vec2u, m: u32) -> u32 {
  if (F.axis == 0u) { return m + N * (line.x + N * line.y); }
  if (F.axis == 1u) { return line.x + N * (m + N * line.y); }
  return line.x + N * (line.y + N * m);
}
@compute @workgroup_size(${WG})
fn fft(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let line = w.xy;
  for (var m = li; m < N; m += ${WG}u) { X[0][m] = A[at(line, m)]; }
  workgroupBarrier();
  var src = 0u; var L = 1u;
  for (var s = 0; s < LG; s++) { // Stockham radix 2
    let dst = 1u - src;
    for (var b = li; b < N / 2; b += ${WG}u) {
      let k = b % L; let j = b / L;
      let a0 = X[src][b]; let a1 = X[src][b + N / 2];
      let th = -F.inv * TAU * f32(k) / f32(2u * L); let tw = vec2f(cos(th), sin(th));
      let t = vec2f(a1.x * tw.x - a1.y * tw.y, a1.x * tw.y + a1.y * tw.x);
      let o = j * 2u * L + k;
      X[dst][o] = a0 + t; X[dst][o + L] = a0 - t;
    }
    workgroupBarrier();
    src = dst; L *= 2u;
  }
  for (var m = li; m < N; m += ${WG}u) { A[at(line, m)] = X[src][m]; }
}
@compute @workgroup_size(8, 8, 4)
fn loadRho(@builtin(global_invocation_id) g: vec3u) { let i = g.x + N * (g.y + N * g.z); A[i] = vec2f(U[i].x - F.mean, 0.0); }
@compute @workgroup_size(8, 8, 4)
fn green(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + N * (g.y + N * g.z);
  var k = vec3f(g); k = select(k, k - f32(N), k > vec3f(f32(N) * 0.5)); k *= TAU; // box length 1
  let k2 = dot(k, k);
  A[i] = select(-2.0 * TAU * F.g / max(k2, 1e-6) * A[i], vec2f(0.0), k2 < 1e-6) / f32(N * N * N);
}
@compute @workgroup_size(8, 8, 4)
fn store(@builtin(global_invocation_id) g: vec3u) { let i = g.x + N * (g.y + N * g.z); Phi[i] = A[i].x; }`;
}

export async function run(c, send, log) {
  const ad = await navigator.gpu.requestAdapter(), L = ad.limits;
  const dev = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize, maxStorageBuffersPerShaderStage: 10 } });
  dev.addEventListener('uncapturederror', (e) => log('GPU ERROR ' + e.error.message.slice(0, 900)));
  const { nx, ny, nz } = c, n = nx * ny * nz, S = GPUBufferUsage;
  const buf = (b, u = 0) => dev.createBuffer({ size: b, usage: S.STORAGE | S.COPY_SRC | S.COPY_DST | u });
  const Us = [0, 1, 2].map(() => buf(n * 16)), Es = [0, 1, 2].map(() => buf(n * 8));
  const par = dev.createBuffer({ size: 64, usage: S.UNIFORM | S.COPY_DST });
  const phi = c.gravity ? buf(n * 4) : null, tab = c.table ? buf(c.table.byteLength) : null;
  if (tab) dev.queue.writeBuffer(tab, 0, c.table);
  // explicit layouts: which of the shared bindings each entry point gets
  const TYPE = { 0: 'read-only-storage', 1: 'read-only-storage', 2: 'read-only-storage', 3: 'read-only-storage', 4: 'storage', 5: 'storage', 6: 'uniform', 7: 'read-only-storage', 8: 'read-only-storage' };
  const lay = (ids, T = TYPE) => dev.createBindGroupLayout({ entries: ids.map((i) => ({ binding: i, visibility: GPUShaderStage.COMPUTE, buffer: { type: T[i] } })) });
  const pipe = async (code, entry, lays) => {
    const m = dev.createShaderModule({ code }), info = await m.getCompilationInfo();
    for (const x of info.messages) if (x.type === 'error') throw new Error(`${entry}: line ${x.lineNum}: ${x.message}\n${code.split('\n').slice(Math.max(0, x.lineNum - 2), x.lineNum + 1).join('\n')}`);
    return dev.createComputePipelineAsync({ layout: dev.createPipelineLayout({ bindGroupLayouts: lays }), compute: { module: m, entryPoint: entry } });
  };
  const bind = (l, list) => dev.createBindGroup({ layout: l, entries: list.map(([i, b]) => ({ binding: i, resource: { buffer: b } })) });
  const dx = c.L / nx, wg = [Math.ceil(nx / 8), Math.ceil(ny / 8), nz === 1 ? 1 : Math.ceil(nz / 4)];
  const setPar = (dt, t, stage) => { const f = new Float32Array(16); f.set([dt, t, dx, stage]); f.set((c.params?.(t) ?? []).slice(0, 12), 4); dev.queue.writeBuffer(par, 0, f); };
  const go = (p, gs, w, enc) => { const e = enc ?? dev.createCommandEncoder(), q = e.beginComputePass(); q.setPipeline(p); gs.forEach((g, i) => q.setBindGroup(i, g)); q.dispatchWorkgroups(...w); q.end(); if (!enc) dev.queue.submit([e.finish()]); };
  setPar(0, 0, 0);
  const T8 = tab ? [8] : [], B8 = tab ? [[8, tab]] : [], P7 = phi ? [7] : [], B7 = phi ? [[7, phi]] : [];
  const li = lay([4, 5, 6, ...T8]), ls = lay([0, 1, 2, 3, 4, 5, 6, ...P7, ...T8]), lr = lay([0, 1, 6, ...T8]), l1 = lay([0], { 0: 'storage' });
  const pi = await pipe(initCode(c), 'init', [li]);
  go(pi, [bind(li, [[4, Us[0]], [5, Es[0]], [6, par], ...B8])], wg);
  const ps = await pipe(stepCode(c), 'advance', [ls]), stepG = {};
  // stage 1: state cur -> 1; stage 2: 1 (with cur) -> the other end
  const sg = (a, b, o) => (stepG[`${a}${b}${o}`] ??= bind(ls, [[0, Us[a]], [1, Es[a]], [2, Us[b]], [3, Es[b]], [4, Us[o]], [5, Es[o]], [6, par], ...B7, ...B8]));
  const pv = await pipe(speedCode(c), 'speed', [lr, l1]), smax = buf(4), rd = dev.createBuffer({ size: 4, usage: S.MAP_READ | S.COPY_DST });
  const pe = await pipe(encodeCode(c), 'encode', [lr, l1]), f = c.down ?? 1, on = [nx / f, ny / f, Math.max(1, nz / f)], ob = on[0] * on[1] * on[2] * 4;
  const out = buf(ob), outR = dev.createBuffer({ size: ob, usage: S.MAP_READ | S.COPY_DST });
  const rg = [0, 1, 2].map((i) => bind(lr, [[0, Us[i]], [1, Es[i]], [6, par], ...B8])), gv = rg, ge = rg, gv1 = bind(l1, [[0, smax]]), ge1 = bind(l1, [[0, out]]);
  let cur = 0;
  const speed = async () => {
    dev.queue.writeBuffer(smax, 0, new Uint32Array([0])); const e = dev.createCommandEncoder();
    go(pv, [gv[cur], gv1], wg, e); e.copyBufferToBuffer(smax, 0, rd, 0, 4); dev.queue.submit([e.finish()]);
    await rd.mapAsync(GPUMapMode.READ); const v = new Float32Array(rd.getMappedRange().slice(0))[0]; rd.unmap(); return v;
  };
  const snap = async (k, t) => {
    setPar(0, t, 0); const e = dev.createCommandEncoder();
    go(pe, [ge[cur], ge1], [Math.ceil(on[0] / 4), Math.ceil(on[1] / 4), nz === 1 ? 1 : Math.ceil(on[2] / 4)], e); e.copyBufferToBuffer(out, 0, outR, 0, ob); dev.queue.submit([e.finish()]);
    await outR.mapAsync(GPUMapMode.READ); const a = new Uint8Array(outR.getMappedRange().slice(0)); outR.unmap(); await send(k, t, a, on);
  };
  // self-gravity
  let grav = () => {};
  if (c.gravity) {
    const code = fftCode(nx), A = buf(n * 8), GT = { 0: 'storage', 1: 'uniform', 2: 'read-only-storage', 3: 'storage' };
    const lf = lay([0, 1], GT), ll = lay([0, 1, 2], GT), lst = lay([0, 3], GT);
    const [pf, pl, pg, pst] = await Promise.all([pipe(code, 'fft', [lf]), pipe(code, 'loadRho', [ll]), pipe(code, 'green', [lf]), pipe(code, 'store', [lst])]);
    const U0 = (ax, inv) => { const b = dev.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); const d = new DataView(new ArrayBuffer(16)); d.setUint32(0, ax, true); d.setFloat32(4, inv, true); d.setFloat32(8, c.gravity.G, true); d.setFloat32(12, c.gravity.mean, true); dev.queue.writeBuffer(b, 0, d.buffer); return b; };
    const fw = [0, 1, 2].map((a) => U0(a, 1)), bw = [0, 1, 2].map((a) => U0(a, -1));
    const gf = fw.map((u) => bind(lf, [[0, A], [1, u]])), gb = bw.map((u) => bind(lf, [[0, A], [1, u]]));
    const gl = [0, 1, 2].map((i) => bind(ll, [[0, A], [1, fw[0]], [2, Us[i]]])), gg = gf[0], gs = bind(lst, [[0, A], [3, phi]]);
    grav = () => { const e = dev.createCommandEncoder(); go(pl, [gl[cur]], wg, e); for (const x of gf) go(pf, [x], [nx, nx, 1], e); go(pg, [gg], wg, e); for (const x of gb) go(pf, [x], [nx, nx, 1], e); go(pst, [gs], wg, e); dev.queue.submit([e.finish()]); };
  }
  const times = c.snaps; let t = 0, k = 0, steps = 0; const T0 = performance.now(); let v = await speed(), last = T0;
  while (k < times.length) {
    if (t >= times[k] - 1e-9) { await snap(k, t); k++; continue; }
    for (let b = 0; b < (c.batch ?? 4) && t < times[k] - 1e-9; b++) {
      const dt = Math.min((c.cfl ?? 0.7) * dx / v, times[k] - t, c.dtmax ?? 1e9);
      if (c.gravity) grav();
      const o = cur === 0 ? 2 : 0;
      setPar(dt, t, 0); go(ps, [sg(cur, cur, 1)], wg);
      setPar(dt, t + dt, 1); go(ps, [sg(1, cur, o)], wg);
      cur = o; t += dt; steps++;
    }
    v = await speed();
    if (!(v > 0) || !Number.isFinite(v)) throw new Error(`bad speed ${v} at t=${t}`);
    if (performance.now() - last > 8000) { last = performance.now(); log(`t=${t.toFixed(4)} step ${steps} vmax ${v.toFixed(2)} snaps ${k}/${times.length} ${(steps * n / (last - T0) / 1000).toFixed(0)} Mcells/s`); }
    if (steps > (c.maxSteps ?? 1e6)) throw new Error('too many steps');
  }
  log(`done: ${steps} steps in ${((performance.now() - T0) / 1000).toFixed(0)} s, ${(steps * n / (performance.now() - T0) / 1000).toFixed(0)} Mcells/s`);
}
