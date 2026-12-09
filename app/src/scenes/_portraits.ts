// Archival darkroom portrait renderer for all 11 galactic dynamics pioneers (Opus 5.5 V3 Spec).
// Pre-grades every verified photo onto an offscreen canvas. Scientists who have died (PIONEERS deceased: true):
// grayscale -> gentle S-curve -> warm ink-to-bone duotone with +8% gold highlight tint. The living keep their colour
// (same S-curve per channel, slightly muted). Framed with a crisp fine gold ring.
import { rgba } from '../engine/palette';
import { F, font } from '../engine/type';
import { clamp, ease } from '../engine/util';
import { PIONEERS } from './_facts';
import { mono, type C2 } from './_stellar';

interface PortraitEntry { local?: string; file?: string; source?: string; license?: string }

function bakeDarkroomPrint(img: HTMLImageElement, colour = false): HTMLCanvasElement {
  const S = 320;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const ctx = cv.getContext('2d')!;
  const sc = Math.max(S / img.width, S / img.height);
  const dw = img.width * sc, dh = img.height * sc;
  // Bias slightly upward so eyes sit consistently around 42% from top
  ctx.drawImage(img, (S - dw) / 2, (S - dh) * 0.28, dw, dh);
  const id = ctx.getImageData(0, 0, S, S);
  const d = id.data;
  const curve = (y: number) => clamp((y < 0.5 ? 0.5 * Math.pow(2 * y, 1.18) : 1 - 0.5 * Math.pow(2 * (1 - y), 1.18)) * 0.94 + 0.03, 0, 1);
  for (let i = 0; i < d.length && colour; i += 4) {
    // living: keep the colour, same S-curve, 15% toward grey so they sit with the archival prints
    const y = (0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!) / 255;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.round(255 * curve(0.85 * (d[i + ch]! / 255) + 0.15 * y));
  }
  for (let i = 0; i < d.length && !colour; i += 4) {
    // Perceived luminance
    const y = (0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!) / 255;
    // Gentle archival darkroom S-curve
    const s = y < 0.5 ? 0.5 * Math.pow(2 * y, 1.18) : 1 - 0.5 * Math.pow(2 * (1 - y), 1.18);
    const t = clamp(s * 0.94 + 0.03, 0, 1);
    const hi = Math.pow(t, 2.0) * 0.08; // +8% gold highlight warmth
    // Map ink (#0b0c12) -> bone (#ebe6da) + subtle gold highlight
    d[i]     = Math.min(255, Math.round((11 + t * 226) + hi * 255));
    d[i + 1] = Math.min(255, Math.round((12 + t * 218) + hi * 198));
    d[i + 2] = Math.min(255, Math.round((18 + t * 200) + hi * 88));
  }
  ctx.putImageData(id, 0, 0);
  // Subtle darkroom edge vignette
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.30, S / 2, S / 2, S * 0.50);
  g.addColorStop(0, 'rgba(11,12,18,0)');
  g.addColorStop(1, 'rgba(11,12,18,0.58)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return cv;
}

export class Portraits {
  prints = new Map<string, HTMLCanvasElement>();
  ready: Promise<void>;

  constructor() {
    this.ready = fetch('/assets/real/portraits/manifest.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then(async (m: Record<string, PortraitEntry>) => {
        await Promise.all(
          Object.entries(m).map(async ([key, entry]) => {
            const fname = entry.local ?? entry.file;
            if (!fname) return;
            const img = new Image();
            img.src = `/assets/real/portraits/${fname}`;
            try {
              await img.decode();
              this.prints.set(key, bakeDarkroomPrint(img, !PIONEERS.find((p) => p.key === key)?.deceased));
            } catch { /* skip broken image */ }
          }),
        );
      })
      .catch(() => {});
  }

  has(key: string) { return this.prints.has(key); }

  drawCard(
    c: C2,
    key: string,
    cx: number,
    cy: number,
    radius: number,
    alpha: number,
    o: { accent?: 'bone' | 'gold' | 'signal' | 'ice' | 'obBlue'; showTopic?: boolean } = {},
  ) {
    const a = clamp(alpha);
    if (a <= 0.005) return;
    const p = PIONEERS.find((x) => x.key === key);
    const print = this.prints.get(key);
    const acc = o.accent ?? 'gold';
    const e = ease.outCubic(a);
    const r = radius * (0.93 + 0.07 * e);

    c.save();
    c.globalAlpha = a;
    // Soft ink backdrop plate behind text + ring for guaranteed legibility
    const bg = c.createRadialGradient(cx, cy + 12, r * 0.6, cx, cy + 12, r * 1.9);
    bg.addColorStop(0, 'rgba(11,12,18,0.62)');
    bg.addColorStop(1, 'rgba(11,12,18,0)');
    c.fillStyle = bg;
    c.fillRect(cx - r * 2, cy - r * 1.6, r * 4, r * 4);

    if (print) {
      c.save();
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.clip();
      c.drawImage(print, cx - r, cy - r, 2 * r, 2 * r);
      c.restore();
    } else {
      c.fillStyle = rgba('ink2', 0.85);
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    }
    // Fine museum gold/accent ring
    c.strokeStyle = rgba(acc, 0.78);
    c.lineWidth = 1.6;
    c.beginPath(); c.arc(cx, cy, r + 2, 0, Math.PI * 2); c.stroke();

    if (p) {
      c.textAlign = 'center';
      c.font = font(F.archivo(100, 800), Math.max(17, Math.round(r * 0.27)));
      c.fillStyle = rgba('bone', 0.96);
      c.fillText(p.name.toUpperCase(), cx, cy + r + 28);
      mono(c, p.years, cx, cy + r + 49, { col: rgba(acc, 0.9), size: 12, align: 'center', tracking: 1.4, keep: true });
      if (o.showTopic) {
        mono(c, p.topic.toUpperCase(), cx, cy + r + 69, { col: rgba('ash', 0.88), size: 11, align: 'center', tracking: 1.1, keep: true });
      }
    }
    c.restore();
  }

  /** A large portrait card (x, y = its top-left corner): the photo, a thin accent frame, name and years, and one big
   *  keyword (the idea the person is known for here), left-aligned under the name ('|' breaks a line). */
  spotlight(c: C2, key: string, alpha: number, o: { accent?: 'bone' | 'gold' | 'signal' | 'ice' | 'obBlue'; x?: number; y?: number; w?: number; keyword?: string; kwSize?: number } = {}) {
    const a = clamp(alpha);
    if (a <= 0.005) return;
    const p = PIONEERS.find((q) => q.key === key);
    const print = this.prints.get(key);
    const acc = o.accent ?? 'gold';
    const w = o.w ?? 200, h = Math.round(w * 1.25), x = o.x ?? 96, y = (o.y ?? 222) + (1 - ease.outCubic(a)) * 14;
    c.save();
    c.globalAlpha = a;
    c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = 28;
    c.fillStyle = rgba('ink', 0.9);
    c.fillRect(x, y, w, h);
    c.shadowBlur = 0;
    if (print) {
      // cover-crop the square print into the 4:5 frame, biased to the face (upper middle)
      const s = Math.min(print.width / w, print.height / h);
      const sw = w * s, sh = h * s;
      c.drawImage(print, (print.width - sw) / 2, Math.max(0, (print.height - sh) * 0.3), sw, sh, x, y, w, h);
    }
    c.strokeStyle = rgba(acc, 0.9); c.lineWidth = 2;
    c.strokeRect(x - 1, y - 1, w + 2, h + 2);
    if (p) {
      c.textAlign = 'left';
      c.font = font(F.archivo(100, 800), Math.max(26, Math.round(w * 0.14)));
      c.fillStyle = rgba('bone', 0.98);
      c.fillText(p.name.toUpperCase(), x, y + h + 34);
      mono(c, p.years, x, y + h + 60, { col: rgba(acc, 0.95), size: 16, tracking: 1.4, keep: true });
    }
    if (o.keyword) {
      const ks = o.kwSize ?? 56;
      c.font = font(F.archivo(100, 900), ks); c.textAlign = 'left';
      c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = 18;
      c.fillStyle = rgba(acc, 1);
      o.keyword.split('|').forEach((ln, i) => c.fillText(ln, x, y + h + 60 + ks * 1.15 * (i + 1)));
      c.shadowBlur = 0;
    }
    c.restore();
  }
}
