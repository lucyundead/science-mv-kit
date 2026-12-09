import { hexToLinear } from './util';

// The whole video lives in a restrained palette: ink, bone, and one signal colour (the star's fire).
// One rare accent (ice, the stellar remnants: white dwarf, neutron star) — see docs/TREATMENT.md.
export const HEX = {
  ink: '#0A0A0B', // background black (slightly warm)
  ink2: '#151517', // raised black (panels, paper-in-the-dark)
  graphite: '#5E5B57', // dim lines, secondary text
  ash: '#9C978F', // mid grey
  bone: '#EEE9DF', // paper white, primary text
  signal: '#FF4D12', // hazard orange: the spark, the fuse, P(doom)
  ember: '#FF8A3D', // hotter, lighter orange for cores/highlights
  blood: '#C21D0B', // deep red-orange for shadows of signal
  acid: '#D8FF3C', // (unused: kept so the shared GLSL constants compile)
  ice: '#BFE3FF', // the remnants: hot white dwarf / neutron star blue-white
  // Twenty Times Around (Galactic Dynamics MV): dark halo indigo, near-IR bulge dust, young OB blue, solar gold
  night: '#151B3A', // deep galactic indigo
  cinder: '#9A3B26', // near-IR dust / red-clump bulge
  silver: '#C8CDD4', // Gaia spacecraft / mirror silver
  pacific: '#1E5E8C', // deep blue
  ochre: '#C48A3F', // warm old-star ochre
  salt: '#F1EEE6', // bright starlight
  violet: '#2B1A52', // dark-matter halo violet
  halo: '#4E63C8', // translucent dark-matter halo contour blue-indigo
  obBlue: '#78C2FF', // young OB spiral-arm stars
  gold: '#FFD166', // Sun's orbital lap trace & Gaia highlights
  dust: '#B84A27', // boxy/peanut near-IR bulge glow
} as const;

export type PaletteKey = keyof typeof HEX;

/** Linear RGB triplets for GL uniforms. */
export const LIN: Record<PaletteKey, [number, number, number]> = Object.fromEntries(
  Object.entries(HEX).map(([k, v]) => [k, hexToLinear(v)]),
) as Record<PaletteKey, [number, number, number]>;

/** CSS rgba() for Canvas2D. */
export function rgba(key: PaletteKey | string, a = 1): string {
  const hex = (HEX as Record<string, string>)[key] ?? key;
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
