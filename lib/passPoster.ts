import type { PassText } from './yearPass.mjs';

/**
 * Årspasset som bild (4:5) i Rosa betong, ritad i webbläsaren. Alltid ljus, så att alla pass som delas
 * ser likadana ut. Inget laddas upp. Delas med sharePoster (lib/poster.ts).
 */
export async function drawPass(
  text: PassText,
  line: { months: { month: number; at: number }[]; ticks: number[] },
  words: { months: string[]; slogan: string },
  fontFamily: string
): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const pad = 88;
  const wide = W - pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const ink = '#111111';
  const muted = '#4a4744';
  const font = (weight: number, px: number) => `${weight} ${px}px ${fontFamily}`;
  try {
    await Promise.all([400, 700, 800].map((w) => document.fonts?.load(font(w, 40))));
  } catch {
    // Reservtypsnittet duger.
  }
  /** Största storleken som får plats på bredden. */
  const fit = (s: string, weight: number, px: number, width: number) => {
    let size = px;
    g.font = font(weight, size);
    while (g.measureText(s).width > width && size > 24) {
      size -= 2;
      g.font = font(weight, size);
    }
    return size;
  };
  g.fillStyle = '#f2c4be';
  g.fillRect(0, 0, W, H);
  // Strecket överst, som på sidan.
  g.fillStyle = ink;
  g.fillRect(0, 0, W, 10);
  g.textBaseline = 'alphabetic';
  g.font = font(800, 56);
  g.fillText(text.title, pad, 138);

  // Antalet resor så stort det går, med ordet bredvid.
  g.font = font(800, 72);
  const unitWidth = g.measureText(text.unit).width;
  fit(text.big, 800, 380, wide - unitWidth - 28);
  const base = 470;
  // Siffrans synliga kant mot marginalen, inte teckenrutans.
  g.fillText(text.big, pad + (g.measureText(text.big).actualBoundingBoxLeft || 0), base);
  const bigWidth = g.measureText(text.big).width;
  g.font = font(800, 72);
  g.fillText(text.unit, pad + bigWidth + 14, base);

  // Året som ett streck, med en markering per resdag.
  const lineY = 580;
  g.fillRect(pad, lineY, wide, 4);
  for (const at of line.ticks) g.fillRect(pad + at * wide - 3, lineY - 36, 6, 36);
  g.fillStyle = muted;
  g.font = font(400, 28);
  for (const m of line.months) g.fillText(words.months[m.month], pad + m.at * wide, lineY + 42);

  g.fillStyle = ink;
  fit(text.verdict, 800, 76, wide);
  g.fillText(text.verdict, pad, 740);

  // Siffrorna som rader på en tavla.
  let y = 790;
  for (const [name, value] of text.rows.slice(0, 5)) {
    g.fillStyle = ink;
    g.fillRect(pad, y, wide, 2);
    g.fillStyle = muted;
    g.font = font(400, 36);
    g.fillText(name, pad, y + 50);
    const left = g.measureText(name).width + 32;
    g.fillStyle = ink;
    fit(value, 700, 36, wide - left);
    g.textAlign = 'right';
    g.fillText(value, W - pad, y + 50);
    g.textAlign = 'left';
    y += 72;
  }

  // Ordmärket med signaturen: pricken över det fristående i:et (måtten från .wm-i i globals.css).
  const wm = 64;
  const wmY = H - 98;
  g.font = font(800, wm);
  g.fillStyle = ink;
  g.fillText('alltid ı tid', pad, wmY);
  const dotX = pad + g.measureText('alltid ').width + 0.0633 * wm;
  g.fillStyle = '#ff6b3d';
  g.fillRect(dotX, wmY - 0.724 * wm, 0.1633 * wm, 0.1267 * wm);
  g.fillStyle = muted;
  g.font = font(400, 32);
  g.fillText(words.slogan, pad, H - 48);
  g.textAlign = 'right';
  g.fillText('alltiditid.se', W - pad, H - 48);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}
