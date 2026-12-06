import * as T from "three";
import { cardFaceUrl } from "./card-deck.js";

export const cardWidth = .26, cardHeight = .43;
const depth = .0048, corner = .013;

function cardOutline() {
  const x = cardWidth / 2, y = cardHeight / 2, r = corner;
  const shape = new T.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

function cardSeal(back) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 846;
  const paint = canvas.getContext("2d");
  const { width, height } = canvas;
  const x = width / 2, y = height / 2;
  const ink = paint.createRadialGradient(x, y, 35, x, y, 530);
  ink.addColorStop(0, back ? "#25284d" : "#4a4150");
  ink.addColorStop(1, "#080d1d");
  paint.fillStyle = ink;
  paint.fillRect(0, 0, width, height);
  const gold = paint.createLinearGradient(0, 60, width, height - 60);
  gold.addColorStop(0, "#a27644");
  gold.addColorStop(.31, "#ffe2a7");
  gold.addColorStop(.55, "#ac8052");
  gold.addColorStop(.77, "#ffe7a8");
  gold.addColorStop(1, "#8c6239");
  paint.fillStyle = paint.strokeStyle = gold;
  function star(cx, cy, size) {
    paint.beginPath();
    paint.moveTo(cx, cy - size);
    paint.quadraticCurveTo(cx + size * .15, cy - size * .15, cx + size * .64, cy);
    paint.quadraticCurveTo(cx + size * .15, cy + size * .15, cx, cy + size);
    paint.quadraticCurveTo(cx - size * .15, cy + size * .15, cx - size * .64, cy);
    paint.quadraticCurveTo(cx - size * .15, cy - size * .15, cx, cy - size);
    paint.fill();
  }
  for (const [inset, stroke] of [[15, 4], [24, 1], [33, 2]]) {
    paint.lineWidth = stroke;
    paint.beginPath();
    paint.roundRect(inset, inset, width - inset * 2, height - inset * 2, 23);
    paint.stroke();
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    paint.save();
    paint.translate(x + sx * 208, y + sy * 375);
    paint.scale(-sx, -sy);
    star(16, 19, 14);
    for (const offset of [0, 12, 25]) {
      paint.beginPath();
      paint.moveTo(1, 97 - offset);
      paint.bezierCurveTo(23, 78 - offset, 18 + offset, 25, 99 - offset, 1);
      paint.stroke();
    }
    paint.restore();
  }
  for (let i = 0; i < 90; i++) {
    paint.globalAlpha = .18 + (i * 23 % 71) / 130;
    star(49 + i * 137 % 415, 54 + i * 277 % 737, i % 7 === 0 ? 5 : 2);
  }
  paint.globalAlpha = .72;
  for (const [rx, ry, turn] of [[143, 171, 0], [151, 80, -.4], [151, 80, .4]]) {
    paint.beginPath();
    paint.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    paint.stroke();
  }
  paint.globalAlpha = 1;
  if (back) {
    const heart = Array.from({ length: 22 }, (_, i) => {
      const a = i * Math.PI * 2 / 22;
      return [x + 6.3 * 16 * Math.sin(a) ** 3,
        y - 6.3 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
    });
    paint.beginPath();
    heart.forEach(([px, py]) => paint.lineTo(px, py));
    paint.closePath();
    paint.stroke();
    heart.forEach(([px, py], i) => star(px, py, i % 4 === 0 ? 8 : 4));
    star(x, y, 29);
  } else {
    paint.beginPath();
    paint.arc(x + 32, y - 48, 23, 0, Math.PI * 2);
    paint.fill();
    paint.beginPath();
    paint.moveTo(x - 106, y + 46);
    paint.quadraticCurveTo(x - 55, y - 21, x + 2, y + 23);
    paint.quadraticCurveTo(x + 56, y + 66, x + 106, y + 9);
    paint.stroke();
    star(x - 44, y - 67, 14);
  }
  star(x, y - 234, 19);
  star(x, y + 234, 19);
  paint.textAlign = "center";
  paint.font = "600 34px serif";
  paint.fillText("心 屿", x, y + 295);
  return new T.CanvasTexture(canvas);
}

// Foil follows the half vector in view space, so the highlight travels as the
// card tilts. Higher tiers add finer grain, rose sparks and spectral bands.
function addFoil(material, finish) {
  material.onBeforeCompile = shader => {
    shader.uniforms.valleyCardTier = finish;
    shader.fragmentShader = "uniform float valleyCardTier;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>", `
      vec3 eye = normalize(vViewPosition);
      vec3 halfLight = normalize(eye + vec3(-.47, .62, .63));
      vec2 foilUV = vMapUv;
      float slope = dot(normal.xy, vec2(.75, .66));
      float stripe = .5 + .5 * cos(foilUV.x * 10. + foilUV.y * 6. + slope * 12.);
      float gleam = pow(max(0., dot(normal, halfLight)), mix(14., 7., valleyCardTier / 6.));
      vec3 foil = vec3(.79, .85, 1.);
      float gain = .085;
      if (valleyCardTier >= 3.) {
        float grain = .8 + .2 * sin(foilUV.y * 790. + foilUV.x * 9.);
        foil = vec3(1., .70, .31) * grain;
        gain = .22;
      }
      if (valleyCardTier >= 5.) {
        float spark = fract(sin(dot(floor(foilUV * vec2(280., 450.)), vec2(127.1, 311.7))) * 43758.5453);
        foil = vec3(1., .57, .63) * (.65 + .9 * step(.988, spark));
        gain = .32;
      }
      if (valleyCardTier >= 6.) {
        foil = .59 + .41 * cos(6.283 * (stripe * .43 + slope * .35 + vec3(.04, .35, .68)));
        gain = .47;
      }
      outgoingLight += foil * gain * gleam * (.16 + .84 * stripe * stripe);
      #include <opaque_fragment>`);
  };
}

export function createTarotCards(track, anisotropy) {
  const keep = resource => { track.add(resource); return resource; };
  const prepare = texture => {
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = Math.min(16, anisotropy);
    return keep(texture);
  };
  const outline = cardOutline();
  const face = keep(new T.ShapeGeometry(outline, 6));
  const positions = face.attributes.position, uv = face.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, positions.getX(i) / cardWidth + .5, positions.getY(i) / cardHeight + .5);
  const edge = keep(new T.ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 6 }));
  edge.translate(0, 0, -depth / 2);
  // The textured planes are the caps. Drawing brass caps beneath them causes
  // depth fighting when a portrait viewport sees the stand from further away.
  const [, sides] = edge.groups;
  edge.setDrawRange(sides.start, sides.count);
  edge.clearGroups();
  const fallback = prepare(cardSeal(false));
  const back = prepare(cardSeal(true));
  const faces = new Map();
  function release(url, entry) {
    entry.request.abort();
    if (entry.texture) {
      entry.texture.dispose();
      track.delete(entry.texture);
      entry.texture.image?.close?.();
    }
    faces.delete(url);
  }
  keep({ dispose() { for (const [url, entry] of faces) release(url, entry); } });

  function load(url, show) {
    let entry = faces.get(url);
    if (!entry) {
      const request = new AbortController();
      entry = { request, listeners: new Set(), texture: null, pending: true };
      faces.set(url, entry);
      fetch(url, { signal: request.signal, mode: url.startsWith("data:") ? "cors" : "same-origin",
        redirect: url.startsWith("../cards/") ? "follow" : "error", credentials: "same-origin" }).then(response => {
        if (response.ok && /^image\/(?:webp|jpeg|png|gif|avif)(?:;|$)/i.test(response.headers.get("content-type") || ""))
          return response.blob();
      }).then(blob => {
        if (!blob || blob.size > 3000000) return null;
        return createImageBitmap(blob, { imageOrientation: "flipY" })
          .then(bitmap => ({ bitmap, flipY: false }))
          .catch(() => createImageBitmap(blob).then(bitmap => ({ bitmap, flipY: true })));
      }).catch(() => null).then(decoded => {
          const bitmap = decoded?.bitmap ?? null;
          if (request.signal.aborted) { bitmap?.close?.(); return; }
          entry.pending = false;
          if (bitmap) {
            entry.texture = prepare(new T.Texture(bitmap));
            entry.texture.flipY = decoded.flipY;
            entry.texture.needsUpdate = true;
          }
          for (const listener of entry.listeners) listener(entry.texture);
        });
    }
    entry.listeners.add(show);
    if (!entry.pending) show(entry.texture);
    return () => {
      entry.listeners.delete(show);
      if (!entry.listeners.size) release(url, entry);
    };
  }

  const backMaterials = [true, false].map(fog => keep(new T.MeshStandardMaterial({
    map: back, emissiveMap: back, emissive: 0xffffff, emissiveIntensity: .16,
    roughness: .4, metalness: .17, fog,
  })));
  return function makeCard(held = false) {
    const group = new T.Group();
    const frontMaterial = keep(new T.MeshStandardMaterial({
      map: fallback, emissiveMap: fallback, emissive: 0xffffff, emissiveIntensity: held ? .12 : .23,
      roughness: .55, metalness: .06, fog: !held,
    }));
    const edgeMaterial = keep(new T.MeshStandardMaterial({
      color: 0xebc581, metalness: .67, roughness: .31, emissive: 0xcda974, emissiveIntensity: .19, fog: !held,
    }));
    const finish = { value: 1 };
    if (held) addFoil(frontMaterial, finish);
    const front = new T.Mesh(face, frontMaterial);
    const reverse = new T.Mesh(face, backMaterials[Number(held)]);
    front.position.z = depth / 2 + .0001;
    reverse.position.z = -front.position.z;
    reverse.rotation.y = Math.PI;
    group.add(new T.Mesh(edge, edgeMaterial), front, reverse);
    const paint = texture => { frontMaterial.map = frontMaterial.emissiveMap = texture || fallback; };
    let unsubscribe, currentUrl = "", source = "procedural", report;
    return {
      group,
      set(card, onSource = () => {}) {
        if (card) {
          edgeMaterial.color.set(card.edgeColor || "#ebc581");
          frontMaterial.roughness = .67 - .057 * (card.tier || 1);
          finish.value = card.tier || 1;
        }
        report = onSource;
        const url = card?.image || (card?.serial ? cardFaceUrl(card.id) : "");
        if (url === currentUrl) { report(source); return; }
        paint(null);
        unsubscribe?.();
        unsubscribe = null;
        currentUrl = url;
        source = url ? "loading" : "procedural";
        report(source);
        if (!url) return;
        unsubscribe = load(url, texture => {
          paint(texture);
          source = texture ? (card.image ? "featured" : "catalog") : "procedural";
          report(source);
        });
      },
    };
  };
}
