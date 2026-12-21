// Builds src/maps/paris-ortho.webp: a 4096x2232 aerial orthophoto of Paris from official IGN Géoplateforme
// BD ORTHO (ORTHOIMAGERY.ORTHOPHOTOS, Licence Ouverte Etalab 2.0), reprojected pixel-for-pixel onto
// paris.json's exact Azimuthal Equal-Area projection so ground & building rooftops align to sub-pixel precision.
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { arrondissements } from "./paris.mjs";
import { WIDTH } from "./lib.mjs";

const ZOOM = 15;
const OUT_W = 4096;
const TILE_PX = 256;
const CONCURRENCY = 12;
const OUT_PATH = fileURLToPath(new URL("../src/maps/paris-ortho.webp", import.meta.url));

const tileUrl = (z, col, row) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0` +
  `&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM` +
  `&TILEMATRIX=${z}&TILEROW=${row}&TILECOL=${col}&FORMAT=image/jpeg`;

const lonToMercX = (lon, n) => ((lon + 180) / 360) * n;
const latToMercY = (lat, n) => {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
};

async function fetchTileRaw(z, col, row) {
  const url = tileUrl(z, col, row);
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const { data } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      return data;
    } catch (err) {
      if (attempt === 4) throw new Error(`Tile ${z}/${col}/${row} failed: ${err.message}`);
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}

async function main() {
  console.log("1/3 Loading Paris projection...");
  const { projection, height } = await arrondissements();
  const outH = Math.round((OUT_W * height) / WIDTH);
  const n = 2 ** ZOOM;

  // Compute Mercator tile bounds covering the full Paris frame.
  let minCol = Infinity, maxCol = -Infinity, minRow = Infinity, maxRow = -Infinity;
  for (let gy = 0; gy <= 20; gy++) {
    for (let gx = 0; gx <= 20; gx++) {
      const [lon, lat] = projection.invert([(gx / 20) * WIDTH, (gy / 20) * height]);
      const mx = lonToMercX(lon, n);
      const my = latToMercY(lat, n);
      minCol = Math.min(minCol, Math.floor(mx));
      maxCol = Math.max(maxCol, Math.floor(mx));
      minRow = Math.min(minRow, Math.floor(my));
      maxRow = Math.max(maxRow, Math.floor(my));
    }
  }

  const cols = maxCol - minCol + 1;
  const rows = maxRow - minRow + 1;
  const mosaicW = cols * TILE_PX;
  const mosaicH = rows * TILE_PX;
  console.log(`2/3 Fetching ${cols * rows} IGN BD ORTHO tiles at z=${ZOOM} (${mosaicW}x${mosaicH} px)...`);

  const mosaic = new Uint8Array(mosaicW * mosaicH * 3);
  const tasks = [];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) tasks.push({ c, r });
  }

  let done = 0;
  async function worker() {
    while (tasks.length > 0) {
      const { c, r } = tasks.pop();
      const rgb = await fetchTileRaw(ZOOM, c, r);
      const ox = (c - minCol) * TILE_PX;
      const oy = (r - minRow) * TILE_PX;
      for (let py = 0; py < TILE_PX; py++) {
        const srcOff = py * TILE_PX * 3;
        const dstOff = ((oy + py) * mosaicW + ox) * 3;
        mosaic.set(rgb.subarray(srcOff, srcOff + TILE_PX * 3), dstOff);
      }
      done++;
      if (done % 48 === 0 || done === cols * rows) {
        process.stdout.write(`  tiles ${done}/${cols * rows}\r`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`\n3/3 Reprojecting onto ${OUT_W}x${outH} exact Paris frame (bilinear)...`);

  const out = Buffer.allocUnsafe(OUT_W * outH * 3);
  const scaleX = WIDTH / OUT_W;
  const scaleY = height / outH;
  for (let y = 0; y < outH; y++) {
    const myMap = (y + 0.5) * scaleY;
    const rowOff = y * OUT_W * 3;
    for (let x = 0; x < OUT_W; x++) {
      const mxMap = (x + 0.5) * scaleX;
      const [lon, lat] = projection.invert([mxMap, myMap]);
      const fx = (lonToMercX(lon, n) - minCol) * TILE_PX - 0.5;
      const fy = (latToMercY(lat, n) - minRow) * TILE_PX - 0.5;
      const x0 = Math.max(0, Math.min(mosaicW - 2, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(mosaicH - 2, Math.floor(fy)));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const ty = Math.max(0, Math.min(1, fy - y0));

      const i00 = (y0 * mosaicW + x0) * 3;
      const i10 = i00 + 3;
      const i01 = i00 + mosaicW * 3;
      const i11 = i01 + 3;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const dst = rowOff + x * 3;
      out[dst] = Math.round(mosaic[i00] * w00 + mosaic[i10] * w10 + mosaic[i01] * w01 + mosaic[i11] * w11);
      out[dst + 1] = Math.round(mosaic[i00 + 1] * w00 + mosaic[i10 + 1] * w10 + mosaic[i01 + 1] * w01 + mosaic[i11 + 1] * w11);
      out[dst + 2] = Math.round(mosaic[i00 + 2] * w00 + mosaic[i10 + 2] * w10 + mosaic[i01 + 2] * w01 + mosaic[i11 + 2] * w11);
    }
  }

  await sharp(out, { raw: { width: OUT_W, height: outH, channels: 3 } })
    .sharpen({ sigma: 0.65 })
    .webp({ quality: 74, smartSubsample: true, effort: 6 })
    .toFile(OUT_PATH);

  const sizeKB = (statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`Wrote ${OUT_PATH} (${OUT_W}x${outH}, ${sizeKB} kB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
