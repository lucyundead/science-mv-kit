// The film's gas simulations (see gas.js). Each returns the full configuration; run.ts can override fields.
// Units are the setup's own; `note` says what they stand for. encode() -> up to 4 channels in 0..1; `keep` picks them.
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** Lane–Emden polytrope of index n in units G = M = R = 1: rows (rho, p, g, m) at r = i / (N - 1). */
function polytrope(n, N = 1024) {
  let x = 1e-6, th = 1, z = 0; const h = 2e-4, P = [[0, 1, 0]];
  while (th > 0) { // z = -x² dθ/dx
    const f = (x, th, z) => [-z / (x * x), x * x * Math.pow(Math.max(th, 0), n)];
    const k1 = f(x, th, z), k2 = f(x + h / 2, th + h / 2 * k1[0], z + h / 2 * k1[1]), k3 = f(x + h / 2, th + h / 2 * k2[0], z + h / 2 * k2[1]), k4 = f(x + h, th + h * k3[0], z + h * k3[1]);
    th += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); z += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); x += h; P.push([x, Math.max(th, 0), z]);
  }
  const x1 = x, z1 = z, rc = x1 ** 3 / (4 * Math.PI * z1), pc = 1 / (4 * Math.PI * (n + 1) * (z1 / x1) ** 2), T = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const q = Math.min(P.length - 1, (i / (N - 1)) * x1 / h), j = Math.floor(q), a = P[j], b = P[Math.min(P.length - 1, j + 1)], u = q - j, t = a[1] + (b[1] - a[1]) * u, m = (a[2] + (b[2] - a[2]) * u) / z1, r = Math.max(1e-6, i / (N - 1));
    T.set([rc * t ** n, pc * t ** (n + 1), i ? m / (r * r) : 0, m], i * 4);
  }
  return T;
}
const TAB = `fn tab(r: f32) -> vec4f { let q = clamp(r, 0.0, 1.0) * 1023.0; let j = i32(q); return mix(Tab[j], Tab[min(j + 1, 1023)], q - f32(j)); }`;

export const setups = {
  /** Sod's shock tube (the code check: run, then check_sod.py). */
  sod: (o) => ({
    note: 'Sod 1978', nx: 256, ny: 8, nz: 8, L: 1, gamma: 1.4, periodic: [0, 1, 1], snaps: [0, 0.2], keep: [0, 1, 2], cfl: 0.5,
    init: 'let l = x.x < 0.0; return W(select(0.125, 1.0, l), vec3f(0.0), select(0.1, 1.0, l), select(0.0, 1.0, l));',
    encode: 'return vec4f(w.r, w.p, w.v.x, w.s);', ...o,
  }),

  /** A cold turbulent cloud that falls under its own weight. Box = 1, sound speed = 1. Barotropic: isothermal until the
   *  density where the Jeans length is 4 cells, stiff above it (what the dust opacity does at 10⁻¹³ g/cm³), so cores stay resolved. */
  cloud: (o) => {
    const N = o.N ?? 256, r = rng(o.seed ?? 7), M = 240, T = new Float32Array(M * 8), mach = o.mach ?? 6, kmin = o.kmin ?? 2, kmax = o.kmax ?? 10, sl = o.slope ?? 1.55; let pw = 0;
    for (let i = 0; i < M; i++) {
      let k; const Kw = kmin * Math.pow(kmax / kmin, r()); do { k = [0, 0, 0].map(() => r() * 2 - 1); } while (Math.hypot(...k) > 1 || Math.hypot(...k) < 0.2); { const h = Math.hypot(...k); k = k.map((x) => Math.round((x / h) * Kw)); if (!Math.hypot(...k)) k = [2, 0, 0]; }
      const K = Math.hypot(...k), d = [r() - 0.5, r() - 0.5, r() - 0.5], dk = (d[0] * k[0] + d[1] * k[1] + d[2] * k[2]) / K, w = 0.35; // mostly solenoidal
      const v = d.map((x, j) => (x - (1 - w) * dk * k[j] / K) * K ** -(sl - 0.0)); pw += (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) / 2;
      T.set([...k.map((x) => x * 2 * Math.PI), r() * 6.2832, ...v, 0], i * 8);
    }
    for (let i = 0; i < M; i++) for (let j = 4; j < 7; j++) T[i * 8 + j] *= mach / Math.sqrt(pw);
    const rho0 = 10, G = Math.PI / (rho0 * (o.lj ?? 0.10) ** 2), rad = Math.PI / (G * (4 / N) ** 2), tff = Math.sqrt(3 * Math.PI / (32 * G * rho0));
    return {
      note: `box 1, c_s 1, G ${G.toFixed(2)}, cloud density ${rho0}, t_ff ${tff.toFixed(4)}, stiff above ${rad.toFixed(0)}`,
      nx: N, ny: N, nz: N, L: 1, iso: true, periodic: [1, 1, 1], gravity: { G, mean: 1.0 }, table: T, down: o.down ?? 1, cfl: 0.6, vmax: 60,
      eos: `return r * (1.0 + pow(r / ${rad.toFixed(2)}, 1.0));`,
      init: `var v = vec3f(0.0); for (var i = 0; i < ${M}; i++) { let a = Tab[2 * i]; v += Tab[2 * i + 1].xyz * cos(dot(a.xyz, x) + a.w); }
        let q = length(x * vec3f(0.92, 1.45, 1.2)) + 0.16 * fbm(x * 4.0, 4); let r = 0.10 + ${rho0.toFixed(1)} * (1.0 - smoothstep(0.12, 0.40, q)) * exp(1.3 * fbm(x * 7.0 + 9.0, 4)); return W(r, v * smoothstep(0.60, 0.32, q), r, 0.0);`,
      encode: 'return vec4f((log(w.r) / 2.302585 + 1.5) / 4.7, 0.0, 0.0, 0.0);', keep: [0], range: [-1.5, 3.2], snaps: lin(0, (o.tend ?? 1.6) * tff, o.n ?? 22), ...o,
    };
  },

  /** A supernova's ejecta sweeping up a wind, in supercomoving coordinates (Martel & Shapiro 1998): x = r / a, a = t / t0,
   *  dτ = dt / a², which for γ = 5/3 and a coasting expansion leaves the Euler equations unchanged. The ejecta start at rest;
   *  the wind blows in. Rayleigh–Taylor fingers grow at the contact. s: 0..0.9 the ejecta's birth radius, 1 the wind. */
  sn: (o) => {
    const N = o.N ?? 256, amax = o.amax ?? 24;
    return {
      note: 'x = r/a, homologous frame; a = 1/(1 - τ)', nx: N, ny: N, nz: N, L: 2.1, gamma: 5 / 3, down: o.down ?? 1, cfl: 0.6, dtmax: 0.01,
      params: (t) => [1 / Math.max(1e-3, 1 - t), 0, 0, 0],
      common: `fn wind(x: vec3f) -> W { let a = P.a.x; let r = max(length(x), 0.05); let n = 1.0 + 1.1 * fbm(x * a * 0.9 + 5.0, 4); let d = ${(o.K ?? 0.004).toFixed(5)} * a / (r * r) * max(n, 0.15);
        let v = -a * x; return W(d, v, 0.004 * d * a * a, 1.0); }`,
      bc: 'w = wind(pos(c));',
      init: `let r = length(x); let q = x * (1.0 + 0.05 * fbm(x * 3.0, 3)); let re = length(q) / 0.86; let clump = exp(2.6 * fbm(x * 6.5 + 3.0, 5));
        if (re < 1.0) { let d = select(pow(re / 0.45, -8.0), 1.0, re < 0.45); return W(max(d * clump, 1e-3), vec3f(0.0), 2e-4 * d, 0.9 * re); } return wind(x);`,
      encode: 'return vec4f((log(max(w.r, 1e-4)) / 2.302585 + 2.5) / 4.0, w.s, (log(max(w.p / w.r, 1e-6)) / 2.302585 + 4.0) / 7.0, 0.0);', keep: [0, 1, 2], range: [-2.5, 1.5],
      snaps: lin(0, 1, o.n ?? 18).map((u) => 1 - 1 / Math.pow(amax, u)), ...o,
    };
  },

  /** The stalled shock of a collapsing core, r = 1 is about 150 km, time unit about 3 ms. Free-falling cold gas hits a standing
   *  shock (γ = 4/3); neutrinos heat ∝ 1/r², the base cools ∝ T⁶ (the "light bulb": Janka 2001; Murphy & Burrows 2008). The
   *  heating is raised after `tup`, and the boiling region breaks out. */
  gain: (o) => {
    const N = o.N ?? 192, H = o.H ?? 0.06, H2 = o.H2 ?? 0.2, tup = o.tup ?? 22;
    return {
      note: 'r=1: 150 km; t=1: 3 ms', nx: N, ny: N, nz: N, L: o.L ?? 6, gamma: 4 / 3, down: o.down ?? 1, cfl: 0.6, vmax: 6, pfloor: 1e-7,
      params: (t) => [H + (H2 - H) * Math.min(1, Math.max(0, (t - tup) / 6)), 0, 0, 0],
      common: `fn atm(r: f32) -> vec2f { let T = (0.49 + 0.5 * (1.0 / r - 1.0)) * 0.25; let d = 7.0 * pow(T / 0.1225, 3.0); return vec2f(d, d * T); }
        fn fall(x: vec3f) -> W { let r = max(length(x), 0.2); let n = 1.0 + 0.25 * fbm(normalize(x) * 2.5 + vec3f(0.0, 0.0, 0.35 * (P.t + r * sqrt(r) * 0.67)), 3);
          let d = pow(r, -1.5) * n; return W(d, -x / r / sqrt(r), d / r * 0.012, 0.0); }
        fn fixState(w0: W, x: vec3f) -> W { var w = w0; let r = length(x); if (r < 0.3) { let a = atm(max(r, 0.24)); w = W(a.x, vec3f(0.0), a.y, 0.0); } return w; }`,
      fix: true, bc: 'w = fall(pos(c));',
      init: 'let r = length(x); if (r > 1.0) { return fall(x); } let a = atm(max(r, 0.24)); let v = -1.0 / (a.x * r * r); return W(a.x * (1.0 + 0.03 * vnoise(x * 9.0)), v * x / r, a.y, 1.0);',
      source: `let r = max(length(x), 0.2); let g = -0.5 / (r * r) * x / r; let T = w.p / w.r; let hot = smoothstep(0.03, 0.06, T);
        let q = w.r * (P.a.x / (r * r) * hot - 5.0 * pow(min(T / 0.414, 1.4), 6.0)) * step(0.3, r); return Src(w.r * g, w.r * dot(w.v, g) + q, 0.0);`,
      // entropy, density (flattened by r²), radial speed, temperature
      encode: 'let r = length(x); let K = w.p / pow(w.r, 4.0 / 3.0); return vec4f(clamp(log(K / 0.02) / 5.0, 0.0, 1.0), clamp((log(w.r) + 1.5) / 8.0, 0.0, 1.0), 0.5 + 0.5 * dot(w.v, x) / max(r, 0.1), clamp(w.p / w.r / 0.45, 0.0, 1.0));',
      keep: [0, 1, 2], snaps: lin(o.t0 ?? 8, o.tend ?? 40, o.n ?? 40), ...o,
    };
  },

  /** A carbon flame in a white dwarf (n = 3 polytrope, G = M = R = 1): burnt ash is hot and light, so it rises in mushrooms and
   *  the flame wrinkles. Advection–reaction–diffusion flame (Khokhlov 1995). After `tdet` the flame speed goes sonic (detonation). */
  ia: (o) => {
    const N = o.N ?? 192, L = 2.5, dx = L / N, s = o.sf ?? 0.2, sd = 1.4, tdet = o.tdet ?? 2.2, Q = o.Q ?? 0.4, r = rng(o.seed ?? 3), B = 26, T = polytrope(3), U = new Float32Array(T.length + B * 4); U.set(T);
    for (let i = 0; i < B; i++) { const z = 2 * r() - 1, a = r() * 6.2832, q = 0.17 * Math.cbrt(r()), h = Math.sqrt(1 - z * z); U.set([q * h * Math.cos(a) + 0.03, q * z + 0.05, q * h * Math.sin(a), 0.03 + 0.045 * r()], T.length + i * 4); }
    return {
      note: `R=1: the white dwarf; flame ${s}`, nx: N, ny: N, nz: N, L, gamma: 1.4, table: U, down: o.down ?? 1, cfl: 0.6, vmax: 12, rfloor: 2e-4, pfloor: 1e-6,
      params: (t) => [t < tdet ? s : s + (sd - s) * Math.min(1, (t - tdet) / 0.15), 0, 0, 0],
      common: TAB,
      init: `let r = length(x); let a = tab(r); var s = 0.0; for (var i = 0; i < ${B}; i++) { let b = Tab[1024 + i]; s = max(s, 1.0 - smoothstep(0.7, 1.3, distance(x, b.xyz) / b.w)); }
        var w = W(max(a.x, 2e-4), vec3f(0.0), max(a.y, 1e-5), 0.0); if (r < 1.0) { w.s = s; let e = w.p / w.r; w.r = w.r * e / (e + ${(0.4 * Q).toFixed(4)} * s); } return w;`,
      source: `let r = length(x); let a = tab(r); var g = vec3f(0.0); if (r > 1e-4) { g = -x / r * select(1.0 / (r * r), a.z, r < 1.0); } if (w.r < 1e-3) { g *= 0.0; }
        let sp = P.a.x * smoothstep(0.02, 0.2, w.r); let kap = 0.45 * sp * ${dx.toFixed(6)}; let tau = 4.0 * kap / max(sp * sp, 1e-6);
        let rate = select(0.0, w.s * (1.0 - w.s) / max(tau, 1e-6), w.s > 0.004 && sp > 1e-4) + kap * lap; return Src(w.r * g, w.r * dot(w.v, g) + w.r * rate * ${Q.toFixed(3)}, w.r * rate);`,
      post: 'o.s = clamp(o.s, 0.0, 1.0);',
      encode: 'return vec4f(w.s, clamp((log(max(w.r, 1e-4)) / 2.302585 + 3.0) / 4.3, 0.0, 1.0), clamp(w.p / w.r / 1.6, 0.0, 1.0), 0.0);', keep: [0, 1, 2], snaps: lin(0, o.tend ?? 3.0, o.n ?? 32), ...o,
    };
  },

  /** Convection under a cooled surface (a stratified layer, γ = 5/3, density ratio about 30): broad warm upflows, narrow cold
   *  lanes, as in solar granulation (Stein & Nordlund 1998). Periodic sideways. Only the surface temperature is kept. */
  conv: (o) => {
    const n = o.N ?? 192, nz = n / 4;
    return {
      note: 'box 4 x 4 x 1, z up', nx: n, ny: n, nz, L: 4, gamma: 5 / 3, periodic: [1, 1, 0], cfl: 0.7, vmax: 20,
      common: 'fn depth(x: vec3f) -> f32 { return 0.5 - x.z; }',
      bc: 'if (q.z != c.z) { w.v.z = -w.v.z; }',
      init: 'let d = depth(x); let T = 1.0 + 9.0 * d; return W(pow(T, 1.5) * (1.0 + 0.04 * vnoise(x * 7.0)), vec3f(0.0), pow(T, 2.5), 0.0);',
      source: `let d = depth(x); let T = w.p / w.r; let cool = 26.0 * (T - 1.0) * smoothstep(0.075, 0.02, d); let heat = 9.0 * (10.6 - T) * smoothstep(0.88, 0.98, d);
        return Src(vec3f(0.0, 0.0, -22.5 * w.r), -22.5 * w.r * w.v.z + w.r * (heat - cool), 0.0);`,
      encode: 'return vec4f(clamp((w.p / w.r - 0.8) / 1.6, 0.0, 1.0), 0.5 + 0.35 * w.v.z, 0.0, 0.0);', keep: [0, 1], zkeep: Math.round(nz * 0.945), snaps: lin(o.t0 ?? 14, o.tend ?? 24, o.n ?? 100), ...o,
    };
  },

  /** Mass transfer in the frame turning with the binary (separation 1, total mass 1, Ω = 1): the donor (left) fills its Roche
   *  lobe, gas slips over L1, falls, misses the other star, hits itself and settles into a disc with two shock arms (Sawada+ 1986). */
  roche: (o) => {
    const N = o.N ?? 768, m1 = o.m1 ?? 0.45, m2 = 1 - m1, cs = o.cs ?? 0.05, phi = (x, y) => -m1 / Math.hypot(x + m2, y) - m2 / Math.hypot(x - m1, y) - 0.5 * (x * x + y * y);
    let lo = -m2 + 0.05, hi = m1 - 0.05; const d = (x) => phi(x + 1e-5, 0) - phi(x - 1e-5, 0); for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; d(m) > 0 ? (lo = m) : (hi = m); }
    const xl = (lo + hi) / 2, pl = phi(xl, 0);
    return {
      note: `m1 (donor, at x=${-m2}) ${m1}, m2 (gainer, at x=${m1}) ${m2}, L1 at ${xl.toFixed(4)}, c_s ${cs}`, nx: N, ny: N, nz: 1, L: 2.0, iso: true, cfl: 0.6, vmax: 12, rfloor: 1e-6, batch: 16, dtmax: 0.6 * (2.0 / N) / 9,
      eos: `return ${(cs * cs).toFixed(6)} * r;`,
      common: `fn pot(x: vec2f) -> f32 { return ${-m1} / max(length(x - vec2f(${-m2}, 0.0)), 0.02) - ${m2} / max(length(x - vec2f(${m1}, 0.0)), 0.01) - 0.5 * dot(x, x); }
        fn fixState(w0: W, x: vec3f) -> W { var w = w0; if (x.x < ${xl.toFixed(5)} && pot(x.xy) < ${pl.toFixed(6)} + 0.004) { w = W(1.0, vec3f(0.0), 0.0, 1.0); w.p = eosP(1.0); }
          let r2 = length(x.xy - vec2f(${m1}, 0.0)); if (r2 < 0.028) { w = W(1e-4, vec3f(0.0), 0.0, 0.0); w.p = eosP(1e-4); } return w; }`,
      fix: true, init: 'return fixState(W(1e-5, vec3f(0.0), 1e-8, 0.0), x);',
      source: `let a = x.xy - vec2f(${-m2}, 0.0); let b = x.xy - vec2f(${m1}, 0.0); let ra = max(length(a), 0.05); let rb = max(length(b), 0.02);
        let f = ${-m1} * a / (ra * ra * ra) - ${m2} * b / (rb * rb * rb) + x.xy + 2.0 * vec2f(w.v.y, -w.v.x); return Src(vec3f(w.r * f, 0.0), 0.0, 0.0);`,
      encode: 'return vec4f(clamp((log(max(w.r, 1e-6)) / 2.302585 + 4.0) / 4.5, 0.0, 1.0), clamp(length(w.v.xy) / 5.0, 0.0, 1.0), 0.0, 0.0);', keep: [0], range: [-4, 0.5], snaps: lin(0, o.tend ?? 24, o.n ?? 120), ...o,
    };
  },

  /** Mass transfer, for the film's two close pairs (the frame turns with the stars; a = GM = Omega = 1; donor m1 on the left). Gas slips over L1, falls, and
   *  either strikes a normal star (rs = its radius: a "wall" that turns with the frame) or swings round a white dwarf (rs = 0: gas that comes within 0.028 is taken away).
   *  Energy equation with cooling: shocked gas shines until it is back at teq(r). q = rho (T - teq) / tc is the light it loses: the picture is drawn from it.
   *  disc > 0 puts a disc in by hand at the start (building one from the stream takes hundreds of orbits); stream and tides then shape it.
   *  Lubow & Shu 1975 (stream), Lubow & Ransom 1975 (impact), Sawada, Matsuda & Hachisu 1986 (spiral shocks). */
  flow: (o) => {
    const N = o.N ?? 1280, L = o.L ?? 1.4, X0 = o.X0 ?? 0.32, m1 = o.m1 ?? 1 / 3, m2 = 1 - m1, cs = o.cs ?? 0.05, h = o.h ?? 0.07, rs = o.rs ?? 0, be = o.beta ?? 0.35, F = (x) => x.toFixed(7);
    const phi = (x, y) => -m1 / Math.hypot(x + m2, y) - m2 / Math.hypot(x - m1, y) - 0.5 * (x * x + y * y); let lo = -m2 + 0.05, hi = m1 - 0.05; const d = (x) => phi(x + 1e-5, 0) - phi(x - 1e-5, 0); for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; d(m) > 0 ? (lo = m) : (hi = m); }
    const xl = (lo + hi) / 2, pl = phi(xl, 0), T0 = cs * cs, rin = rs || 0.028;
    return {
      note: `donor ${m1.toFixed(4)} at x=${(-m2).toFixed(4)}, gainer ${m2.toFixed(4)} at x=${m1.toFixed(4)}, L1 at ${xl.toFixed(5)}, phi_L1 ${pl.toFixed(6)}, c_s ${cs}, disc H/r ${h}, cooling ${be}/Omega_K, box centre x=${X0}`, nx: N, ny: N, nz: 1, L, gamma: 5 / 3, cfl: 0.5, theta: 1.5, vmax: 9, rfloor: 1e-6, pfloor: 1e-10, batch: 16, dtmax: (0.5 * L) / N / (rs ? 5 : 8),
      common: `fn XY(x: vec3f) -> vec2f { return x.xy + vec2f(${F(X0)}, 0.0); }
        fn pot(x: vec2f) -> f32 { return ${F(-m1)} / max(length(x - vec2f(${F(-m2)}, 0.0)), 0.02) - ${F(m2)} / max(length(x - vec2f(${F(m1)}, 0.0)), 0.01) - 0.5 * dot(x, x); }
        fn teq(x: vec2f) -> f32 { let r = max(length(x - vec2f(${F(m1)}, 0.0)), 0.02); return ${F(T0)} + ${rs ? '0.0' : `${F(h * h * m2)} / r * smoothstep(0.44, 0.26, r)`}; }
        fn tcool(x: vec2f) -> f32 { let r = clamp(length(x - vec2f(${F(m1)}, 0.0)), 0.02, 0.45); return ${F(be / Math.sqrt(m2))} * r * sqrt(r); }
        fn fixState(w0: W, x3: vec3f) -> W { var w = w0; let x = XY(x3); if (x.x < ${F(xl)} && pot(x) < ${F(pl + (o.over ?? 0.004))}) { let g = exp(${F(o.gust ?? 0.8)} * smoothstep(${F(xl - 0.16)}, ${F(xl - 0.02)}, x.x) * fbm(vec3f(x * 17.0, P.t * 5.0), 2)); w = W(g, vec3f(0.0), g * ${F(T0)}, 1.0); }   // the giant boils: uneven gas at L1 (put in by hand)
          let r2 = length(x - vec2f(${F(m1)}, 0.0)); if (r2 < ${F(rin)}) { w = ${rs ? `W(1.0, vec3f(0.0), ${F(T0)}, 0.0)` : `W(1e-5, vec3f(0.0), 1e-5 * teq(x), 0.0)`}; } return w; }`,
      fix: true, init: `let y = XY(x); let a = y - vec2f(${F(m1)}, 0.0); let r = max(length(a), 0.02); let S = ${F(o.disc ?? 0)} * pow(r / 0.1, -0.75) * smoothstep(0.03, 0.05, r) * smoothstep(${F(o.rd ?? 0.32)}, ${F((o.rd ?? 0.32) * 0.82)}, r) * (1.0 + 0.10 * vnoise(vec3f(y * 30.0, 1.0)));
        let u = sqrt(max(${F(m2)} / r - 1.75 * teq(y), 0.0)) - r; let d = S + 1e-5; return fixState(W(d, vec3f(-a.y, a.x, 0.0) / r * u * step(1e-4, S), d * teq(y), 0.0), x);`,
      post: `{ let y = XY(x); let Tq = teq(y); let T = o.p / o.r; o.p = o.r * (Tq + max(T - Tq, 0.0) * exp(-P.dt / tcool(y))); }`,
      source: `let y = XY(x); let a = y - vec2f(${F(-m2)}, 0.0); let b = y - vec2f(${F(m1)}, 0.0); let ra = max(length(a), 0.05); let rb = max(length(b), 0.02);
        let f = ${F(-m1)} * a / (ra * ra * ra) - ${F(m2)} * b / (rb * rb * rb) + y; return Src(vec3f(w.r * (f + 2.0 * vec2f(w.v.y, -w.v.x)), 0.0), w.r * dot(w.v.xy, f), 0.0);`,
      encode: `let y = XY(x); let q = w.r * max(w.p / w.r - 1.02 * teq(y), 0.0) / tcool(y); return vec4f(clamp((log(max(w.r, 1e-6)) / 2.302585 + 4.0) / 4.5, 0.0, 1.0), clamp((log(max(q, 1e-7)) / 2.302585 + 4.0) / 5.5, 0.0, 1.0), clamp(0.5 + w.v.x / 10.0, 0.0, 1.0), clamp(0.5 + w.v.y / 10.0, 0.0, 1.0));`,
      keep: [0, 1, 2, 3], range: [-4, 0.5], snaps: lin(o.t0 ?? 0, o.tend ?? 5, o.n ?? 60), ...o,
    };
  },

  /** A whole red giant in a box: gravity softened in the core, heated there, cooled at the surface; it boils in a few huge cells
   *  (after Freytag et al. 2002; Chiavassa et al. 2009). R = 1. */
  giant: (o) => {
    const N = o.N ?? 160;
    return {
      note: 'R = 1, GM = 1, core softened at 0.3', nx: N, ny: N, nz: N, L: 2.7, gamma: 5 / 3, cfl: 0.65, vmax: 6, rfloor: 1e-4, pfloor: 1e-6, down: o.down ?? 1,
      common: `fn ph(r: f32) -> f32 { return -1.0 / sqrt(r * r + 0.09); } fn Te(r: f32) -> f32 { return 0.4 * (ph(1.02) - ph(r)); }`,
      init: 'let r = length(x); let T = max(Te(r), 0.004); let d = select(1e-3 * exp(-min((r - 1.0) / 0.05, 3.0)), pow(T / 0.4, 1.5) * 3.0 + 1e-3, r < 1.0); return W(d * (1.0 + 0.1 * vnoise(x * 6.0) * step(r, 1.0)), vec3f(0.0), d * T, 0.0);',
      source: `let r = max(length(x), 1e-3); let g = -r / pow(r * r + 0.09, 1.5) * x / r; let T = w.p / w.r; let heat = ${hex2(o.lum ?? 0.10)} * exp(-r * r / 0.04);
        let cool = ${hex2(o.cool ?? 7)} * (T - 0.012) * smoothstep(0.12, 0.012, w.r) * step(0.012, T); let drag = 0.35 * smoothstep(1.15, 1.3, r);
        return Src(w.r * (g - drag * w.v * 6.0), w.r * (dot(w.v, g) - 6.0 * drag * dot(w.v, w.v)) + w.r * (heat - cool), 0.0);`,
      encode: 'return vec4f(clamp((log(max(w.r, 1e-4)) / 2.302585 + 4.0) / 4.5, 0.0, 1.0), clamp(sqrt(max(w.p / w.r, 0.0) / 0.12), 0.0, 1.0), 0.0, 0.0);', keep: [0, 1], range: [-4, 0.5], snaps: lin(o.t0 ?? 20, o.tend ?? 44, o.n ?? 40), ...o,
    };
  },
  /** A young star's disc from above (vertically summed gas). Locally isothermal, H/r = 0.05 (r/4)^¼, no added viscosity. Two planets open gaps and drive
   *  spiral arms. GM = 1; the frame turns with planet 1, which therefore sits at (4, 0). q = planet mass / star mass. q1 = q2 = 0, cut = 0 tests the bare disc. */
  disc: (o) => {
    const N = o.N ?? 1024, r1 = 4, r2 = o.r2 ?? 6.8, q1 = o.q1 ?? 3.5e-3, q2 = o.q2 ?? 2.2e-3, h1 = o.h ?? 0.05, W1 = r1 ** -1.5, W2 = r2 ** -1.5, P1 = (2 * Math.PI) / W1, s1 = (0.6 * h1 * r1) ** 2, s2 = (0.6 * h1 * (r2 / 4) ** 0.25 * r2) ** 2, F = (x) => x.toFixed(8);
    return {
      note: `GM = 1; planet 1 q ${q1} at (4, 0), planet 2 q ${q2} at r ${r2}, turning ${F(W2 - W1)} rad per unit time in this frame; frame ${F(W1)} rad; H/r ${h1} at r 4; one orbit of planet 1 = ${P1.toFixed(3)}`, nx: N, ny: N, nz: 1, L: 20, gamma: 1.01, cfl: 0.5, vmax: 4, rfloor: 1e-6, pfloor: 1e-12, batch: 24, dtmax: (0.5 * 20) / N / 1.2,
      params: (t) => { const g = Math.min(1, t / (2 * P1)), k = g * g * (3 - 2 * g), a = (W2 - W1) * t; return [r2 * Math.cos(a), r2 * Math.sin(a), q1 * k, q2 * k]; },
      common: `fn c2(r: f32) -> f32 { return ${F(h1 * h1 * 0.5)} / sqrt(max(r, 0.5)); }
        fn sig0(r: f32) -> f32 { return max(smoothstep(0.95, 1.35, r) * (1.0 - smoothstep(7.9, 9.0, r)) / max(r, 0.5), 2e-4); }
        fn eq(x: vec3f) -> W { let r = max(length(x.xy), 1e-3); let q = max(r, 0.5); let u = sqrt(max(1.0 / q - 1.5 * c2(q), 0.0)) - ${F(W1)} * r; let s = sig0(r); return W(s, vec3f(-x.y, x.x, 0.0) / r * u, s * c2(r), 0.0); }
        fn fixState(w: W, x: vec3f) -> W { let r = length(x.xy); if (r < 0.85 || r > 9.6) { return eq(x); } return w; }`,
      fix: true, init: `let w = eq(x); let r = length(x.xy); let q1 = (r - 4.0) / 0.72; let q2 = (r - ${F(r2)}) / 0.95; let cut = 1.0 - ${F(o.cut ?? 0.93)} * exp(-q1 * q1 * q1 * q1) - ${F(0.92 * (o.cut ?? 0.93))} * exp(-q2 * q2 * q2 * q2);   // gaps begun by hand: emptying them takes hundreds of orbits; the planets then shape them and keep them open
        let d = w.r * max(cut, 0.03) * (1.0 + 0.04 * vnoise(x * 3.0) * step(1.4, r)); return W(d, w.v, d * c2(r), 0.0);`, post: 'o.p = o.r * c2(length(x.xy));',
      source: `let r = max(length(x.xy), 0.5); let d1 = x.xy - vec2f(${F(r1)}, 0.0); let d2 = x.xy - P.a.xy;
        var g = -x.xy / (r * r * r) - P.a.z * d1 / pow(dot(d1, d1) + ${F(s1)}, 1.5) - P.a.w * d2 / pow(dot(d2, d2) + ${F(s2)}, 1.5) - P.a.z * vec2f(${F(1 / r1 ** 2)}, 0.0) - P.a.w * P.a.xy * ${F(1 / r2 ** 3)} + ${F(W1 * W1)} * x.xy;
        g += ${F(2 * W1)} * vec2f(w.v.y, -w.v.x); return Src(vec3f(w.r * g, 0.0), w.r * dot(w.v.xy, g), 0.0);`,
      encode: 'let r = length(x.xy); return vec4f(clamp((log(max(w.r * max(r, 0.5), 1e-5)) / 2.302585 + 2.5) / 3.5, 0.0, 1.0), clamp(0.5 + 0.5 * dot(w.v.xy, x.xy) / max(r, 0.1) / 0.1, 0.0, 1.0), 0.0, 0.0);', keep: [0], range: [-2.5, 1], snaps: lin(o.t0 ?? 0, o.tend ?? 20 * P1, o.n ?? 12), ...o,
    };
  },

  /** One jet of a young star, moving up through still gas. It is INJECTED at the bottom (its launch by magnetic fields is not in this code); its flight is simulated.
   *  Units: jet radius 1, mean jet speed 1, gas around it density 1. The jet is 4 times denser, Mach 25, its speed pulses, and hot gas cools by radiation
   *  (cooling time tc / density). Fast gas runs into slow gas: knots. Tracer s = 1 in the jet; the picture gets a faint glow of the
   *  jet gas itself (0.0006 density) on top of the light of the shocks (the heat they lose). */
  jet: (o) => {
    const nr = o.nr ?? 6, NX = o.NX ?? 96, NZ = o.NZ ?? 352, L = NX / nr, LZ = NZ / nr, ca = 0.04, g = 5 / 3, pa = (ca * ca) / g, rj = o.eta ?? 4, A = o.A ?? 0.28, Pp = o.P ?? 17, tc = o.tc ?? 10, th = o.wob ?? 0.045, F = (x) => (Number.isInteger(x) ? `${x}.0` : `${x}`);
    return {
      note: `jet radius 1 = ${nr} cells, length ${LZ.toFixed(1)}, density ratio ${rj}, speed 1 with pulses of ${A}, ${(0.65 * A).toFixed(2)}, ${(0.35 * A).toFixed(2)} and periods ${Pp}, ${(0.37 * Pp).toFixed(1)}, ${(0.17 * Pp).toFixed(1)}, cooling time ${tc} / density, sound speed outside ${ca}`, nx: NX, ny: NX, nz: NZ, L, gamma: g, cfl: 0.5, vmax: 4, rfloor: 1e-3, pfloor: 1e-6, down: o.down ?? 1, dtmax: 0.25 / nr,   // the code cannot see the inflow before it is in the box
      params: (t) => { const S = (p, f) => Math.sin((2 * Math.PI * t) / p + f), v = 1 + A * (S(Pp, 0) + 0.65 * S(Pp * 0.37, 1.3) + 0.35 * S(Pp * 0.17, 0.4)), w = (2 * Math.PI * t) / (Pp * 2.4); return [v * Math.min(1, t / 0.5), th * Math.cos(w), th * Math.sin(w), t]; },
      bc: `if (c.z < 0) { let y = pos(vec3i(c.x, c.y, 0)); let d = length(y.xy); let k = smoothstep(1.2, 0.8, d); w = W(mix(w.r, ${F(rj)}, k), mix(vec3f(w.v.xy, -w.v.z), P.a.x * vec3f(P.a.y, P.a.z, 1.0) * (1.0 + 0.06 * vnoise(vec3f(y.xy * 2.2, P.a.w * 0.9))), k), mix(w.p, ${F(3 * pa)}, k), mix(w.s, 1.0, k)); }`,
      init: `return W(1.0 + 0.25 * vnoise(x * 0.6), vec3f(0.0), ${F(pa)}, 0.0);`,
      post: `{ let T = o.p / o.r; let T0 = ${F(pa)}; if (T > T0) { o.p = o.r * (T0 + (T - T0) * exp(-P.dt * o.r / ${F(tc)})); } }`,
      encode: `let T = w.p / w.r; let e = w.r * w.r * max(T - ${F(1.6 * pa)}, 0.0) / ${F(tc)} + 0.0006 * w.r * w.s; return vec4f(clamp((log(max(e, 1e-6)) / 2.302585 + 4.0) / 4.5, 0.0, 1.0), clamp((log(max(T, 1e-5)) / 2.302585 + 3.0) / 2.6, 0.0, 1.0), clamp((log(max(w.r, 1e-3)) / 2.302585 + 1.0) / 3.0, 0.0, 1.0), w.s);`,
      keep: [0, 1], range: [-4, 0.5], snaps: lin(o.t0 ?? 0, o.tend ?? 130, o.n ?? 14), ...o,
    };
  },
};
function hex2(x) { return Number.isInteger(x) ? `${x}.0` : `${x}`; }
