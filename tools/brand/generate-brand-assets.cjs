// Gera variações da marca a partir do logo original (fundo branco).
const sharp = require('sharp');
const [src, outDir] = process.argv.slice(2);
const SOLID = 0.68; // alfa bruto a partir do qual o pixel é considerado sólido

async function load(region) {
  let img = sharp(src).removeAlpha();
  if (region) img = img.extract(region);
  return img.raw().toBuffer({ resolveWithObject: true });
}

// "Desmistura" do branco: recupera cor + alfa assumindo cor sobre fundo branco.
function unblend(r, g, b) {
  const aRaw = 1 - Math.min(r, g, b) / 255;
  const a = Math.min(1, aRaw / SOLID);
  if (a <= 0.01) return [0, 0, 0, 0];
  if (a >= 1) return [r, g, b, 255];
  const f = (v) => Math.max(0, Math.min(255, Math.round((v - (1 - a) * 255) / a)));
  return [f(r), f(g), f(b), Math.round(a * 255)];
}

// Versão para fundos escuros: tinta -> branco, roxos -> lavanda.
function lightVariant(r, g, b) {
  const [cr, cg, cb, a] = unblend(r, g, b);
  if (!a) return [0, 0, 0, 0];
  const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
  const t = Math.max(0, Math.min(1, (lum - 18) / (80 - 18))); // 0 = tinta, 1 = roxo
  const W = [255, 255, 255], L = [201, 179, 247];
  return [0, 1, 2].map((i) => Math.round(W[i] + (L[i] - W[i]) * t)).concat(a);
}

async function render(name, region, fn, pad) {
  const { data, info } = await load(region);
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const px = fn(data[i], data[i + 1], data[i + 2]);
    out[j] = px[0]; out[j + 1] = px[1]; out[j + 2] = px[2]; out[j + 3] = px[3];
  }
  let img = sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).trim({ threshold: 1 });
  const trimmed = await img.png().toBuffer();
  let final = sharp(trimmed);
  if (pad) {
    const m = await sharp(trimmed).metadata();
    const side = Math.max(m.width, m.height) + pad * 2;
    final = sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: trimmed, gravity: 'center' }]);
  }
  await final.png({ compressionLevel: 9 }).toFile(`${outDir}/${name}`);
  const m = await sharp(`${outDir}/${name}`).metadata();
  console.log(name, m.width + 'x' + m.height);
}

(async () => {
  const emblem = { left: 1326, top: 150, width: 290, height: 205 };
  await render('novera-logo.png', null, unblend);
  await render('novera-logo-light.png', null, lightVariant);
  await render('novera-emblem.png', emblem, unblend, 12);
  await render('novera-emblem-light.png', emblem, lightVariant, 12);
  await sharp(`${outDir}/novera-emblem.png`).resize(64, 64).png().toFile(`${outDir}/favicon-64.png`);
  console.log('ok');
})();
