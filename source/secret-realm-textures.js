/**
 * source/secret-realm-textures.js (v5 Ultimate Edition)
 * Zero-external-asset 512x512 procedural 3-channel PBR texture generator
 * for the Secret Realm's carved wet temple ashlar stone (albedo + tangent normal + roughness).
 */

import * as T from "three";

export function createTempleStonePbrSet(size = 512) {
  if (typeof document === "undefined") {
    return { map: null, normalMap: null, roughnessMap: null };
  }

  const colorCanvas = document.createElement("canvas");
  const heightCanvas = document.createElement("canvas");
  colorCanvas.width = heightCanvas.width = size;
  colorCanvas.height = heightCanvas.height = size;

  const cCtx = colorCanvas.getContext("2d");
  const hCtx = heightCanvas.getContext("2d");

  // 1. Base slate stone fill + medium neutral height
  cCtx.fillStyle = "#2c4d5e";
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = "#989898";
  hCtx.fillRect(0, 0, size, size);

  // 2. Deterministic ashlar stone courses (8 rows x staggered blocks)
  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = 0.86 + rand() * 0.28;
      const cr = Math.round(42 * shade);
      const cg = Math.round(76 * shade);
      const cb = Math.round(94 * shade);

      // Stone block face
      cCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
      cCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);

      // Raised beveled block in height map
      const hv = Math.round(145 + rand() * 45);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(bx + 4, by + 4, colW - 8, rowH - 8);

      // Deep dark mortar joints + subtle turquoise moss in seams
      cCtx.strokeStyle = rand() > 0.55 ? "#133540" : "#0e222c";
      cCtx.lineWidth = 4;
      cCtx.strokeRect(bx + 1, by + 1, colW - 2, rowH - 2);

      hCtx.strokeStyle = "#242424";
      hCtx.lineWidth = 5;
      hCtx.strokeRect(bx + 1, by + 1, colW - 2, rowH - 2);
    }
  }

  // 3. Subtle mineral speckles & damp water streaks
  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 0.8 + rand() * 2.2;
    cCtx.fillStyle = rand() > 0.7 ? "rgba(90,195,215,0.12)" : "rgba(12,28,38,0.18)";
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();

    const grainH = rand() > 0.5 ? "rgba(220,220,220,0.14)" : "rgba(40,40,40,0.18)";
    hCtx.fillStyle = grainH;
    hCtx.fillRect(x, y, rad * 1.4, rad * 1.4);
  }

  // 4. Derive Tangent-Space Normal Map & Roughness Map from heightCanvas
  const src = hCtx.getImageData(0, 0, size, size).data;
  const nCanvas = document.createElement("canvas");
  const rCanvas = document.createElement("canvas");
  nCanvas.width = rCanvas.width = size;
  nCanvas.height = rCanvas.height = size;
  const nCtx = nCanvas.getContext("2d");
  const rCtx = rCanvas.getContext("2d");
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const sample = (x, y) => src[((((y + size) % size) * size + ((x + size) % size)) * 4)] / 255;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.8;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.8;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      nImg.data[i]     = ((-dx * inv) * 0.5 + 0.5) * 255;
      nImg.data[i + 1] = ((-dy * inv) * 0.5 + 0.5) * 255;
      nImg.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      nImg.data[i + 3] = 255;

      // Wet polished stone faces (0.42) vs rough mossy crevices (0.94)
      const h01 = src[i] / 255;
      const roughByte = Math.round((0.94 - h01 * 0.52) * 255);
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = roughByte;
      rImg.data[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new T.CanvasTexture(colorCanvas);
  map.colorSpace = T.SRGBColorSpace;
  const normalMap = new T.CanvasTexture(nCanvas);
  const roughnessMap = new T.CanvasTexture(rCanvas);

  for (const tex of [map, normalMap, roughnessMap]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = 8;
  }

  return { map, normalMap, roughnessMap };
}
