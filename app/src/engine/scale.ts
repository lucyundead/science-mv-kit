// Output resolution multiplier, read once from the page URL (`?scale=2` renders 3840x2160).
// Scenes keep laying out in logical 1920x1080 px; the engine renders at SCALE x that.
// Kept in its own module so glsl/common.ts can use it without an import cycle through gl.ts.
function readScale() {
  if (typeof location === 'undefined') return 1;
  const s = Math.round(Number(new URLSearchParams(location.search).get('scale') ?? '1'));
  return Number.isFinite(s) && s >= 1 ? Math.min(s, 4) : 1;
}

/**
 * `?portrait=1`: the phone version (9:16). The frame is 1920 logical px wide, like the landscape one, and 3413.3 tall;
 * the 1920x1080 layout every scene draws sits in the middle band, and the 3D view is extended above and below it
 * (same horizontal field of view, a taller vertical one). It renders at 0.5625 physical px per logical px: 1080x1920.
 */
export const PORTRAIT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('portrait');

/** Physical pixels per logical pixel of the output (?scale= 1..4, default 1; times 0.5625 in portrait). */
export const SCALE = readScale() * (PORTRAIT ? 0.5625 : 1);
