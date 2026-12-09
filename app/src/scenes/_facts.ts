// Verified galactic dynamics constants and citations (docs/DESIGN.md §§3-4).
// Every number displayed on screen comes from this file.

export const FACTS = {
  /** Astrophysical gravitational constant in kpc (km/s)^2 / Msun. */
  G_KPC: 4.30091e-6,
  /** Time unit: 1 kpc / (km/s) in Gyr. */
  KPC_PER_KMS_GYR: 0.977792,

  sun: {
    ageGyr: 4.567,            // Solar System CAI age [Connelly12]
    r0Kpc: 8.178,             // Galactocentric radius R0 [GRAVITY19]
    r0EilersKpc: 8.122,       // R0 used in Eilers+19 rotation curve [Eilers19]
    vcKms: 229.0,             // Circular velocity at R0 [Eilers19]
    periodMyr: 218.0,         // 2*pi*R0 / vc ≈ 218 Myr [Eilers19; GRAVITY19]
    lapsExact: 20.95,         // 4567 / 218 ≈ 21 ("twenty times around") [Connelly12; Eilers19]
    rBirthKpc: 6.6,           // Inferred birth radius (hypothesis, ±0.9 kpc) [WFD96; Frankel20]
    vAheadLsrKms: 12.24,      // Sun's azimuthal peculiar velocity V_sun [SBD10]
    uSunKms: 11.1,            // Radial peculiar velocity U_sun (toward GC) [SBD10]
    wSunKms: 7.25,            // Vertical peculiar velocity W_sun (toward NGP) [SBD10]
    zSunPc: 20.8,             // Sun height above Galactic midplane (pc) [Bennett & Bovy 2019]
  },

  stability: {
    opRatioCrit: 0.14,        // Ostriker-Peebles bar stability threshold T/|W| > 0.14 [OP73]
    toomreQCrit: 1.0,         // Local axisymmetric stability Q = sigma_R * kappa / (3.36 G Sigma) [Toomre64]
    toomreCoeff: 3.36,        // Stellar disc numerical factor in Toomre Q [Toomre64]
    asymDriftDenomKms: 80.0,  // Solar-neighbourhood v_a ≈ sigma_R^2 / (80 km/s) [DB98; SBD10]
  },

  bar: {
    patternSpeedKmsKpc: 39.0, // MW bar pattern speed ~39 km/s/kpc [Portail17; Sanders19]
    barAngleDeg: 27.0,        // Bar major axis angle from Sun-GC line (deg) [WG13; WGP15]
    barHalfLenKpc: 5.0,       // Long bar half-length ~5 kpc [WGP15]
  },

  gaia: {
    launch: '2013-12-19',     // Launched on a Soyuz-Fregat from Kourou [ESA, Gaia launch, 19 Dec 2013]
    scienceEnd: '2025-01-15', // End of science observations [ESA25]
    passivated: '2025-03-27', // Spacecraft switched off & passivated [ESA25]
    dr3SourcesB: 1.81,        // Gaia DR3 catalogue size (billion sources) [GaiaDR3]
    dr4Months: 66,            // Gaia DR4 data baseline (months) [GaiaDR4]
    dr4Release: 'DEC 2026',   // Gaia DR4 release date [GaiaDR4]
  },

  future: {
    mwM31HorizonGyr: 10,      // Time horizon for MW-M31 merger chance [Sawala25]
    mwM31MergerPct: 50,       // ~50% merger probability within 10 Gyr [Sawala25]
  },
} as const;

export interface Pioneer {
  key: string;
  name: string;
  short: string;
  years: string;
  topic: string;
  cite: string;
  deceased?: boolean;
}

export const PIONEERS: Pioneer[] = [
  { key: 'peebles', name: 'P. J. E. Peebles', short: 'PEEBLES', years: 'Peebles 1969', topic: 'Tidal-torque galaxy spin', cite: 'Peebles 1969' },
  { key: 'ostriker', name: 'J. P. Ostriker', short: 'OSTRIKER', years: '1937–2025', topic: 'Dark halos stabilize discs', cite: 'Ostriker & Peebles 1973', deceased: true },
  { key: 'rubin', name: 'Vera C. Rubin', short: 'RUBIN', years: '1928–2016', topic: 'Flat outer rotation curves', cite: 'Rubin et al. 1980', deceased: true },
  { key: 'toomre', name: 'Alar Toomre', short: 'TOOMRE', years: 'Toomre 1964, 1981', topic: 'Q stability, swing amp, tidal tails', cite: 'Toomre 1964, 1981' },
  { key: 'lin', name: 'C. C. Lin', short: 'LIN', years: '1916–2013', topic: 'Spiral density wave theory', cite: 'Lin & Shu 1964', deceased: true },
  { key: 'shu', name: 'Frank H. Shu', short: 'SHU', years: '1943–2023', topic: 'Spiral density waves', cite: 'Lin & Shu 1964', deceased: true },
  { key: 'sellwood', name: 'Jerry A. Sellwood', short: 'SELLWOOD', years: 'Sellwood & Carlberg 1984', topic: 'Transient spirals & churning', cite: 'Sellwood & Carlberg 1984' },
  { key: 'binney', name: 'James J. Binney', short: 'BINNEY', years: 'Sellwood & Binney 2002', topic: 'Radial migration & Galactic Dynamics', cite: 'Sellwood & Binney 2002' },
  { key: 'athanassoula', name: 'E. Athanassoula', short: 'ATHANASSOULA', years: 'Athanassoula 2002, 2003', topic: 'Bar–halo angular momentum exchange', cite: 'Athanassoula 2002, 2003' },
  { key: 'gerhard', name: 'Ortwin Gerhard', short: 'GERHARD', years: 'Wegg & Gerhard 2013', topic: 'Boxy/peanut X-bulge & MW bar', cite: 'Wegg & Gerhard 2013' },
  { key: 'chandrasekhar', name: 'S. Chandrasekhar', short: 'CHANDRASEKHAR', years: '1910–1995', topic: 'Dynamical friction', cite: 'Chandrasekhar 1943', deceased: true },
];
