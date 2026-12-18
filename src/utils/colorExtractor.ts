export interface AmbientPalette {
  accent1: string; // "R G B" for CSS rgb(var(--bg-accent-1) / alpha)
  accent2: string;
}

export const DEFAULT_AMBIENT_PALETTE: AmbientPalette = {
  accent1: "112 52 214", // Deep Violet
  accent2: "45 42 138",  // Deep Indigo
};

interface RgbBucket {
  r: number;
  g: number;
  b: number;
  score: number;
  count: number;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h, s, l];
}

function clampColor(r: number, g: number, b: number): string {
  // Prevent overly washed-out white or pitch black accents so Liquid Glass always glows richly
  const max = Math.max(r, g, b);
  let scale = 1;
  if (max > 225) {
    scale = 225 / max;
  } else if (max < 85 && max > 0) {
    scale = 115 / max;
  }
  const cr = Math.min(235, Math.max(24, Math.round(r * scale)));
  const cg = Math.min(235, Math.max(20, Math.round(g * scale)));
  const cb = Math.min(235, Math.max(36, Math.round(b * scale)));
  return `${cr} ${cg} ${cb}`;
}

export function applyAmbientPalette(palette: AmbientPalette): void {
  const root = document.documentElement;
  root.style.setProperty("--bg-accent-1", palette.accent1);
  root.style.setProperty("--bg-accent-2", palette.accent2);
}

/**
 * Extracts 2 dominant, vibrant, visually distinct colors from a cover art image
 * using an offscreen 48x48 canvas.
 */
export async function extractAmbientColors(imageSrc?: string | null): Promise<AmbientPalette> {
  if (!imageSrc) {
    return DEFAULT_AMBIENT_PALETTE;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(DEFAULT_AMBIENT_PALETTE);
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize into 12 hue buckets + saturation/luminance weighting
        const buckets = new Map<number, RgbBucket>();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;

          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);

          // Skip near-black and near-white pixels
          if (l < 0.08 || l > 0.92) continue;

          const hueBin = Math.floor(h * 12) % 12;
          const weight = (0.35 + s * 1.8) * (1 - Math.abs(l - 0.5) * 1.1);

          const existing = buckets.get(hueBin);
          if (existing) {
            existing.r += r * weight;
            existing.g += g * weight;
            existing.b += b * weight;
            existing.score += weight;
            existing.count += 1;
          } else {
            buckets.set(hueBin, {
              r: r * weight,
              g: g * weight,
              b: b * weight,
              score: weight,
              count: 1,
            });
          }
        }

        const sorted = Array.from(buckets.entries())
          .filter(([, b]) => b.score > 0.5)
          .sort((a, b) => b[1].score - a[1].score);

        if (sorted.length === 0) {
          resolve(DEFAULT_AMBIENT_PALETTE);
          return;
        }

        const [primaryBin, primary] = sorted[0];
        const pR = primary.r / primary.score;
        const pG = primary.g / primary.score;
        const pB = primary.b / primary.score;

        // Pick a second color from a reasonably distant hue bin if available
        let secondary = sorted[1]?.[1];
        for (const [bin, bucket] of sorted.slice(1)) {
          const dist = Math.min(Math.abs(bin - primaryBin), 12 - Math.abs(bin - primaryBin));
          if (dist >= 2) {
            secondary = bucket;
            break;
          }
        }

        const sR = secondary ? secondary.r / secondary.score : pR * 0.65;
        const sG = secondary ? secondary.g / secondary.score : pG * 0.65;
        const sB = secondary ? secondary.b / secondary.score : Math.min(220, pB * 1.15);

        resolve({
          accent1: clampColor(pR, pG, pB),
          accent2: clampColor(sR, sG, sB),
        });
      } catch {
        resolve(DEFAULT_AMBIENT_PALETTE);
      }
    };

    img.onerror = () => resolve(DEFAULT_AMBIENT_PALETTE);
    img.src = imageSrc;
  });
}
