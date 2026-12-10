import { skyHeading, skyShader, sunDirection } from "./valley-sky.js";
import { lakeStillness, moonLakeZ, riverEnd, riverStart, waterLevel, waterfalls, worldEdge } from "./terrain.js";
import { waterfallFoot } from "./ravine.js";
import { injectPhotorealForestSurface } from "./overworld-photoreal-fx.js";
import { loadPhotogrammetryPbrSet, applyAntiTilingMicroDetail, applyWorldRockPbr } from "./pbr-surface-loader.js";
import { createWaterRippleNormal, mobileWaterFragment } from "./genshin-water-reflection.js";

// The local moss and slate tiles are complemented by procedural grain for wood and bark.
export function createSurfaceKit(
  T,
  {
    ground, riverX, riverHalfWidth, rng, clamp,
    horizon, mirror, rockTexture, soilTexture, atmosphereUniforms, mobile, environment,
  },
  tracked,
) {
  const random = rng(47821);
  const time = { value: 0 };
  const wetness = { value: 0 }, frost = { value: 0 };
  function updateClimate(dt, weather, season, sky) {
    const wet = weather === "rain" || weather === "thunder";
    const icy = season === "winter" && sky === "morning";
    wetness.value = clamp(wetness.value + dt * (wet ? .25 : -.125), 0, 1);
    frost.value = clamp(frost.value + dt * (icy ? .33 : -.24), 0, 1);
  }
  const keep = (value) => {
    tracked.add(value);
    return value;
  };
  const waterEnvMap = { value: null };
  const uWaterEnvSize = { value: new T.Vector3() };
  const uWaterEnvIntensity = { value: 1 };
  function setWaterEnvironment(texture, intensity) {
    if (!mobile) return;
    if (texture && waterEnvMap.value !== texture) {
      const { width, height } = texture.image;
      waterEnvMap.value = texture;
      uWaterEnvSize.value.set(1 / width, 1 / height, Math.log2(height / 4));
    }
    uWaterEnvIntensity.value = intensity;
  }
  setWaterEnvironment(environment, 1);
  function canvasTexture(canvas, colorSpace = T.NoColorSpace) {
    const texture = keep(new T.CanvasTexture(canvas));
    texture.colorSpace = colorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 8;
    return texture;
  }
  function canvasMap(paint, size = 512) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    paint(canvas.getContext("2d"), size);
    return canvasTexture(canvas, T.SRGBColorSpace);
  }
  function heightTexture(heightCanvas, writePixel) {
    const { width, height } = heightCanvas;
    const heights = heightCanvas.getContext("2d").getImageData(0, 0, width, height).data;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(width, height);
    const sample = (x, y) => heights[((y + height) % height * width + (x + width) % width) * 4] / 255;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        writePixel(pixels.data, i, x, y, sample);
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvasTexture(canvas);
  }
  function heightCanvasToNormalMap(heightCanvas, strength = 2.4) {
    return heightTexture(heightCanvas, (pixels, i, x, y, h) => {
      const tl = h(x - 1, y - 1), t = h(x, y - 1), tr = h(x + 1, y - 1);
      const l = h(x - 1, y), r = h(x + 1, y);
      const bl = h(x - 1, y + 1), b = h(x, y + 1), br = h(x + 1, y + 1);
      const nx = (tl + 2 * l + bl - tr - 2 * r - br) * strength / 4;
      // Canvas rows increase downward, while texture V increases upward.
      const ny = (bl + 2 * b + br - tl - 2 * t - tr) * strength / 4;
      const invLength = 1 / Math.hypot(nx, ny, 1);
      pixels[i] = (nx * invLength * .5 + .5) * 255;
      pixels[i + 1] = (ny * invLength * .5 + .5) * 255;
      pixels[i + 2] = (invLength * .5 + .5) * 255;
    });
  }
  function heightCanvasToRoughnessMap(heightCanvas, roughMin = 0.65, roughMax = 0.96) {
    return heightTexture(heightCanvas, (pixels, i, x, y, h) => {
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 255 * (roughMax + (roughMin - roughMax) * h(x, y));
    });
  }
  function canvasPbrSet(paint, size = 512, { strength, roughMin, roughMax } = {}) {
    const heightCanvas = document.createElement("canvas");
    heightCanvas.width = heightCanvas.height = size;
    const heightCtx = heightCanvas.getContext("2d", { willReadFrequently: true });
    heightCtx.fillStyle = "#808080";
    heightCtx.fillRect(0, 0, size, size);
    const map = canvasMap((ctx) => paint(ctx, heightCtx, size), size);
    return {
      map,
      normalMap: heightCanvasToNormalMap(heightCanvas, strength),
      roughnessMap: heightCanvasToRoughnessMap(heightCanvas, roughMin, roughMax),
    };
  }
  function grain(ctx, size, palette, frequency, amplitude = 16) {
    const pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // The sinusoidal base meets at the tile edges. Fine grain hides repeats.
        const n =
          Math.sin((x / size) * Math.PI * 8) *
            Math.cos((y / size) * Math.PI * 6) +
          Math.sin(
            (x / size) * Math.PI * 22 + Math.sin((y / size) * Math.PI * 8),
          ) *
            0.3;
        const fine = (random() - 0.5) * amplitude;
        const i = (y * size + x) * 4;
        pixels.data[i] = palette[0] + n * frequency + fine;
        pixels.data[i + 1] = palette[1] + n * frequency + fine;
        pixels.data[i + 2] = palette[2] + n * frequency + fine;
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }
  const soilMap = soilTexture ?? canvasMap((ctx, size) => {
    grain(ctx, size, [204, 197, 185], 9, 19);
    for (let i = 0; i < 140; i++) {
      const x = random() * size;
      const y = random() * size;
      const length = 3 + random() * 18;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(247,226,181,.12)" : "rgba(53,71,63,.09)";
      ctx.lineWidth = 1.5 + random() * 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + length * 0.5, y + length * 0.21, x + length, y - length * 0.14);
      ctx.stroke();
    }
    // Gravel and damp forest litter stay small enough for close walking.
    for (let i = 0; i < 7500; i++) {
      const x = random() * size,
        y = random() * size;
      const r = 0.3 + random() * 1.6;
      ctx.fillStyle =
        i % 7 === 0 ? "rgba(239,226,189,.42)" : "rgba(60,53,38,.13)";
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.4, r, random() * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(106,99,66,.18)";
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 550; i++) {
      const x = random() * size,
        y = random() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 7, y + random() * 11);
      ctx.stroke();
    }
  });
  const rockMap = rockTexture ?? canvasMap((ctx, size) => {
    grain(ctx, size, [182, 188, 192], 13, 22);
    for (let i = 0; i < 3000; i++) {
      ctx.fillStyle = i % 3 ? "rgba(30,46,56,.12)" : "rgba(240,214,182,.16)";
      ctx.beginPath();
      const r = random() * 3.2 + 0.2;
      ctx.ellipse(
        random() * size,
        random() * size,
        r * 1.8,
        r,
        random() * 6,
        0,
        6.2832,
      );
      ctx.fill();
    }
    for (let j = 0; j < 12; j++) {
      let y = random() * size;
      ctx.strokeStyle = "rgba(69,72,58,.12)";
      ctx.lineWidth = random() * 1.6 + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x < size; x += 10) {
        y += (random() - 0.5) * 12;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  const woodMap = canvasPbrSet((ctx, heightCtx, size) => {
    grain(ctx, size, [168, 149, 126], 7, 13);
    const knots = [[.24, .28, 1], [.74, .65, -1], [.51, .84, 1]];
    const period = 2 * Math.PI / size;
    for (let i = 0; i < 260; i++) {
      const y = random() * size;
      const wide = i < 36;
      const dark = i % 9 < 6;
      ctx.strokeStyle = dark ? "rgba(65,42,28,.20)" : "rgba(231,209,176,.21)";
      ctx.lineWidth = wide ? 4 + random() * 17 : .32 + random() ** 2 * 2.3;
      const grainLine = new Path2D();
      for (let x = 0; x <= size; x += 4) {
        let bend = Math.sin(x * period + y * .048) * (4 + 3 * Math.sin(y * .066));
        for (const [kx, ky, hand] of knots) {
          const dx = (x / size - kx) * 9, dy = (y / size - ky) * 12;
          bend += (dy + hand * .26) * 27 * Math.exp(-dx * dx - dy * dy);
        }
        if (x === 0) grainLine.moveTo(x, y + bend);
        else grainLine.lineTo(x, y + bend);
      }
      ctx.stroke(grainLine);
      if (!wide && dark) {
        heightCtx.strokeStyle = "rgba(33,33,33,.44)";
        heightCtx.lineWidth = ctx.lineWidth;
        heightCtx.stroke(grainLine);
      }
    }
    for (const [u, v, hand] of knots) {
      ctx.fillStyle = "rgba(64,42,29,.47)";
      ctx.beginPath();
      ctx.ellipse(u * size, v * size, 7.9, 2.6, hand * .15, 0, 2 * Math.PI);
      ctx.fill();
      for (let ring = 0; ring < 7; ring++) {
        ctx.strokeStyle = ring % 2 ? "rgba(229,196,149,.37)" : "rgba(79,48,28,.57)";
        ctx.lineWidth = .7 + random() * .9;
        ctx.beginPath();
        ctx.ellipse(u * size, v * size, 6.5 + ring * 5.4, 2.2 + ring * 2.0,
          hand * .15, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 74; i++) {
      const x = random() * size, y = random() * size;
      const length = 4 + random() ** 3 * 118;
      ctx.fillStyle = i % 4 ? "rgba(66,42,26,.34)" : "rgba(223,199,161,.35)";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length * .28, y - .65 - random() * 1.32);
      ctx.lineTo(x + length, y + (random() - .5) * 3.4);
      ctx.closePath();
      ctx.fill();
    }
  });
  const barkMap = canvasPbrSet((ctx, heightCtx, size) => {
    grain(ctx, size, [127, 108, 87], 11, 27);
    // Broken plates have chipped edges, a pale lip and a dark recessed side.
    const barkTones = ["#775e49", "#917460", "#675749", "#a18b71", "#897962", "#7c6b54"];
    const columns = 28, spacing = size / columns;
    for (let i = 0; i < columns; i++) {
      const phase = random() * Math.PI * 2, width = spacing * (.76 + random() * .54);
      const first = -38 - random() * 40;
      for (let y = first; y < size + 32;) {
        const length = 12 + random() ** .72 * 92;
        const x = i * spacing + Math.sin(y * .042 + phase) * 5 + (random() - .5) * 7;
        const edge = x + (random() - .5) * 13, lip = width * (.34 + random() * .26);
        const points = [[x - lip, y], [x + width * .10, y - length * .05],
          [x + width * .50, y + length * .17], [x + width * .64, y + length * .46],
          [edge + lip * .32, y + length * .67], [edge + lip * .53, y + length],
          [edge - lip * .53, y + length * .89], [x - width * .49, y + length * .48]];
        const paint = barkTones[Math.floor(random() * barkTones.length)];
        for (const offset of [-size, 0, size]) {
          if (x + offset < -40 || x + offset > size + 40) continue;
          const plate = new Path2D();
          points.forEach(([px, py], corner) => {
            if (corner === 0) plate.moveTo(px + offset, py);
            else plate.lineTo(px + offset, py);
          });
          plate.closePath();
          heightCtx.fillStyle = "#a7a7a7";
          heightCtx.fill(plate);
          heightCtx.lineWidth = .7 + width * .09;
          heightCtx.strokeStyle = "rgba(40,40,40,.7)";
          heightCtx.stroke(plate);
          ctx.fillStyle = paint;
          ctx.globalAlpha = .61;
          ctx.fill(plate);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = "rgba(43,35,30,.50)";
          ctx.lineWidth = .7 + width * .09;
          ctx.stroke(plate);
          ctx.beginPath();
          ctx.moveTo(points[0][0] + offset + 2, points[0][1] + 2);
          ctx.lineTo(points[7][0] + offset + 2, points[7][1]);
          ctx.lineTo(points[6][0] + offset + 2, points[6][1] - 3);
          ctx.strokeStyle = "rgba(186,164,130,.48)";
          ctx.lineWidth = .9;
          ctx.stroke();
        }
        y += length * (.80 + random() * .16);
      }
    }
    for (let i = 0; i < 1200; i++) {
      const x = random() * size,
        y = random() * size;
      ctx.strokeStyle = i % 6 ? "rgba(43,34,26,.23)" : "rgba(206,179,140,.26)";
      ctx.lineWidth = 0.3 + random() * 1.25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 5, y + random() * 23 + 4);
      ctx.stroke();
    }
    for (let patch = 0; patch < 21; patch++) {
      const x = random() * size, y = random() * size, spread = 4 + random() * 18;
      for (let mote = 0; mote < 30; mote++) {
        const radius = Math.sqrt(random()) * spread, axis = random() * 2 * Math.PI;
        ctx.fillStyle = mote % 4 ? "rgba(149,159,112,.27)" : "rgba(176,161,108,.47)";
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(axis) * radius * .84, y + Math.sin(axis) * radius * 1.3,
          .45 + random() ** 1.4 * 3.1, .6 + random() * 2.8, axis, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  });
  const ceramicTileMap = canvasPbrSet((ctx, heightCtx, size) => {
    const r = rng(9131);
    grain(ctx, size, [182, 188, 190], 8, 10);
    const cols = 8, rows = 8, cw = size / cols, rh = size / rows;
    heightCtx.fillStyle = "#505050";
    heightCtx.fillRect(0, 0, size, size);
    heightCtx.fillStyle = "#d8d8d8";
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        heightCtx.fillRect(col * cw + 2, row * rh + 2, cw - 4, rh - 4);
      }
    }
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const g = ctx.createLinearGradient(x, 0, x + cw, 0);
      g.addColorStop(0, "rgba(22,28,32,0.22)");
      g.addColorStop(0.28, "rgba(235,240,242,0.08)");
      g.addColorStop(0.72, "rgba(210,218,222,0.04)");
      g.addColorStop(1, "rgba(18,24,28,0.24)");
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, cw, size);
    }
    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      ctx.fillStyle = "rgba(20,26,30,0.18)";
      ctx.fillRect(0, y, size, 2.2);
      ctx.fillStyle = "rgba(240,244,246,0.07)";
      ctx.fillRect(0, y + 2.2, size, 1.5);
    }
    for (let i = 0; i < 850; i++) {
      ctx.fillStyle = r() > 0.5 ? "rgba(32,38,40,0.11)" : "rgba(224,228,224,0.08)";
      ctx.fillRect(r() * size, r() * size, 1.5 + r() * 3, 1.5 + r() * 3);
    }
  }, 512, { strength: 1.6, roughMin: .56, roughMax: .94 });
  const plasterStoneMap = canvasPbrSet((ctx, heightCtx, size) => {
    const r = rng(4729);
    grain(ctx, size, [212, 208, 200], 8, 9);
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = r() > 0.45 ? "rgba(72,68,62,0.08)" : "rgba(246,242,234,0.10)";
      ctx.fillRect(r() * size, r() * size, 2 + r() * 5, 1.5 + r() * 4);
    }
    heightCtx.fillStyle = "rgba(35,35,35,.45)";
    for (let i = 0; i < 2400; i++) {
      heightCtx.fillRect(r() * size, r() * size, .7 + r() * 1.8, .7 + r() * 1.8);
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = "rgba(88,82,74,0.055)";
      ctx.beginPath();
      ctx.ellipse(r() * size, r() * size, 8 + r() * 22, 4 + r() * 14, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const archTextures = { wood: woodMap.map, tile: ceramicTileMap.map, plaster: plasterStoneMap.map };

  function pbrChannels({ map, normalMap, roughnessMap }, normalStrength = .85) {
    return { map, normalMap, roughnessMap, normalScale: new T.Vector2(normalStrength, normalStrength) };
  }
  const archPbr = {
    wood: pbrChannels(woodMap, .55),
    tile: { ...pbrChannels(ceramicTileMap, .52), envMapIntensity: 1.05 },
    plaster: { ...pbrChannels(plasterStoneMap, .45), map: null },
  };

  function textured(source, { normalStrength, ...extra } = {}) {
    const singleMap = source.isTexture;
    return keep(new T.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0,
      ...(singleMap
        ? { map: source, bumpMap: source, bumpScale: .055, roughness: .92, ...extra }
        : { ...extra, ...pbrChannels(source, normalStrength), bumpMap: null, roughness: 1.0 }),
    }));
  }
  // Small angular chips settle into the compacted earth between the fern beds.
  const trailMap = canvasPbrSet((ctx, heightCtx, size) => {
    grain(ctx, size, [151, 134, 111], 7, 19);
    const chip = ["#736e63", "#afa58f", "#8c877b", "#b9aa8c", "#695e50"];
    for (let i = 0; i < 5200; i++) {
      const x = random() * size, y = random() * size;
      const r = 0.46 + random() ** 3 * 4.8, a = random() * Math.PI;
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      ctx.fillStyle = chip[i % chip.length];
      const pebble = new Path2D();
      pebble.moveTo(x - dx, y - dy);
      pebble.lineTo(x - dy * 0.41, y + dx * 0.41);
      pebble.lineTo(x + dx * 0.90, y + dy * 0.90);
      pebble.lineTo(x + dy * 0.24, y - dx * 0.24);
      ctx.fill(pebble);
      heightCtx.fillStyle = r > 2 ? "#bdbdbd" : "#a0a0a0";
      heightCtx.fill(pebble);
      if (r > 2.0) {
        ctx.beginPath();
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x - dy * 0.41, y + dx * 0.41);
        ctx.strokeStyle = "rgba(226,207,167,.44)";
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
  });
  function terrainFinish(material, isTrail) {
    const detailMapUniform = { value: isTrail ? trailMap.map : soilMap };
    const floorNormal = { value: trailMap.normalMap };
    const floorOrm = { value: trailMap.roughnessMap };
    material.userData.detailMapUniform = detailMapUniform;
    material.userData.floorNormal = floorNormal;
    material.userData.floorOrm = floorOrm;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.detailMap = detailMapUniform;
      shader.uniforms.floorNormal = floorNormal;
      shader.uniforms.floorOrm = floorOrm;
      shader.uniforms.valleyWetness = wetness;
      shader.uniforms.valleyFrost = frost;
      const surfaceVarying = isTrail ? "varying float vTread; varying vec2 vHabitat;" : "varying vec3 vStoneNormal;";
      const detailVertex = isTrail ? "vTread = tread; vHabitat = habitat;"
        : "vStoneNormal = inverseTransformDirection(transformedNormal, viewMatrix);";
      shader.vertexShader =
        (isTrail ? "attribute float tread; attribute vec2 habitat;\n" : "")
        + surfaceVarying + "\nvarying vec3 vSurfaceWorld;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 surfacePosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          surfacePosition = instanceMatrix * surfacePosition;
        #endif
        vSurfaceWorld = (modelMatrix * surfacePosition).xyz;
        ${detailVertex}`,
      );
      shader.fragmentShader =
        "uniform sampler2D detailMap, floorNormal, floorOrm;\nuniform float valleyWetness, valleyFrost;\n" + surfaceVarying
        + "\nvarying vec3 vSurfaceWorld;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `${isTrail ? `
        vec2 tiles = vSurfaceWorld.xz;
        vec3 mossPaint = texture2D(map, vMapUv).rgb;
        vec2 gravelUv = tiles * .49 + vec2(.22,-.17);
        vec3 gravel = texture2D(detailMap, gravelUv).rgb;
        vec2 diagonal = vec2(tiles.x * .11 - tiles.y * .08, tiles.y * .11 + tiles.x * .08);
        vec3 litter = texture2D(map, diagonal).rgb;
        float green = smoothstep(-.032, .071, mossPaint.g - mossPaint.r);
        float treadMask = smoothstep(.17, .9, vTread + (litter.r - .085) * 1.8 - green * .13);
        vec3 forestFloor = mossPaint * (1.65 + litter.g * 3.2) + vec3(.022,.019,.012);
        ${mobile ? `float canopyShade = 0.89 + 0.08 * sin(tiles.x * .32 + tiles.y * .47)
          * cos(tiles.y * .22 - tiles.x * .15);
        forestFloor *= mix(vec3(.98, 1.13, .85), vec3(1.0), vHabitat.x) * canopyShade;` : ""}
        float leafMould = vHabitat.x * smoothstep(.10, .66, .25 + 3.5 * litter.r - 2.4 * litter.g);
        vec3 leafBed = gravel * vec3(.82,.61,.41) + mossPaint * .68;
        forestFloor = mix(forestFloor, leafBed, leafMould * .68);
        float silt = vHabitat.y * smoothstep(.065, .26, gravel.r + litter.r);
        forestFloor = mix(forestFloor, gravel * vec3(.61,.65,.57) + mossPaint * .49, silt * .72);
        vec3 compactedEarth = gravel * (0.82 + litter.r * 2.3);
        diffuseColor.rgb *= mix(forestFloor, compactedEarth, treadMask);
        float puddleField = 0.5 + 0.5 * sin(tiles.x * 0.44 + cos(tiles.y * 0.37) * 1.35)
          * cos(tiles.y * 0.51 - sin(tiles.x * 0.33) * 1.15);
        float puddle = valleyWetness * smoothstep(0.60, 0.86, puddleField + treadMask * 0.18) * (0.28 + 0.72 * treadMask);
        float wetRim = valleyWetness * smoothstep(0.46, 0.70, puddleField + treadMask * 0.18);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.77, 0.80), wetRim * 0.65);
        float surfaceRoughness = mix(${mobile ? "clamp(texture2D(floorOrm, vMapUv).g, .55, .98)" : ".95 - silt * .18"},
          texture2D(roughnessMap, gravelUv).g, treadMask);
        float waterline = .51 + litter.r * 2.2;` : `
        // Blend the three projections on oblique faces. Large slabs and small chips share a scale.
        vec3 stonePosition = vSurfaceWorld * vec3(.46, .71, .46);
        vec3 axis = abs(normalize(vStoneNormal));
        vec3 weights = axis * axis;
        weights *= weights;
        weights /= weights.x + weights.y + weights.z;
        vec3 stone = weights.x * texture2D(map, stonePosition.zy).rgb
          + weights.y * texture2D(map, stonePosition.xz).rgb
          + weights.z * texture2D(map, stonePosition.xy).rgb;
        vec3 growth = texture2D(detailMap, vSurfaceWorld.xz * .41 + vSurfaceWorld.y * vec2(.16,.31)).rgb;
        float ledge = smoothstep(-.06, .88, vStoneNormal.y);
        float stoneValue = dot(stone, vec3(.24,.64,.12));
        float flakes = smoothstep(.038, .145, stoneValue);
        float creviceAo = mix(.82, 1.05, smoothstep(.022, .125, stoneValue));
        float mossMask = smoothstep(.010, .105, growth.g - growth.r * .65 + ledge * .085);
        mossMask *= mix(.56, 1.0, ledge) * smoothstep(.029, .094, growth.g);
        vec3 mineral = (stone * 1.35 + mix(vec3(.028,.032,.036), vec3(.115,.108,.095), flakes)) * creviceAo;
        float lichen = smoothstep(.055, .107, growth.r) * (.18 + .19 * ledge) * flakes;
        mineral = mix(mineral, vec3(.31,.293,.188), lichen);
        vec3 mossPaint = mix(vec3(.045,.058,.027), vec3(.195,.248,.108), clamp(growth.g * 4.0, 0., 1.));
        diffuseColor.rgb = mix(diffuseColor.rgb * mineral, mossPaint, mossMask * .84);
        float relief = mix(stoneValue * .82, growth.g * .46, mossMask);
        float surfaceRoughness = mix(.68 + flakes * .14, .96, mossMask);
        float waterline = .44 + growth.g * 2.0;`}
        float dampness = 1.0 - smoothstep(.04, waterline, vSurfaceWorld.y);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(.60,.69,.73), dampness);
        ${isTrail ? `float ice = valleyFrost * (1.0 - treadMask) *
          smoothstep(.05,.27, green*.21 + litter.g + .024*sin(tiles.x*2.1)*cos(tiles.y*2.8));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.69 + vec3(.14,.19,.23), ice*.59);`
          : `diffuseColor.rgb *= mix(vec3(1.), vec3(.66,.75,.82), valleyWetness * (.62+.38*ledge));`}`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <normal_fragment_maps>",
        isTrail ? `
        vec3 gravelNormal = texture2D(normalMap, gravelUv).xyz * 2.0 - 1.0;
        float groundRelief = (1.0 - puddle * .85) * (1.0 - smoothstep(9.0, 30.0, length(vViewPosition)));
        ${mobile ? `vec3 forestNormal = texture2D(floorNormal, vMapUv).xyz * 2.0 - 1.0;
        gravelNormal = mix(forestNormal, gravelNormal, treadMask);
        gravelNormal.xy *= normalScale * groundRelief;
        normal = normalize(getTangentFrame(-vViewPosition, normal, vMapUv) * gravelNormal);` :
        `gravelNormal.xy *= normalScale * mix(.25, 1.0, treadMask) * groundRelief;
        normal = normalize(getTangentFrame(-vViewPosition, normal, gravelUv) * gravelNormal);`}` :
        `// Use the height of the visible layer at a fixed world scale, dampened in rain to prevent 2x2 quad mosaic aliasing.
        vec2 pixelSize = max(vec2(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), vec2(.003));
        vec2 heightGradient = vec2(dFdx(relief), dFdy(relief)) / pixelSize;
        float reliefFade = 1.0 - smoothstep(9.0, 30.0, length(vViewPosition));
        float wetSmooth = ${isTrail ? "1.0 - puddle * 0.85" : "mix(1.0, 0.30, valleyWetness * (0.28 + 0.72 * ledge))"};
        normal = perturbNormalArb(-vViewPosition, normal,
          clamp(heightGradient * bumpScale * reliefFade * wetSmooth, -.13, .13), faceDirection);
        vec3 dNdx = dFdx(normal);
        vec3 dNdy = dFdy(normal);
        float normalVar = clamp(dot(dNdx, dNdx) + dot(dNdy, dNdy), 0.0, 1.0);
        roughnessFactor = clamp(sqrt(roughnessFactor * roughnessFactor + normalVar * ${isTrail ? "0.45" : "0.72"}), ${isTrail ? "0.14" : "0.36"}, 0.98);`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(surfaceRoughness, .42, dampness * .72);
        ${isTrail
          ? "roughnessFactor = mix(roughnessFactor, .46, valleyWetness * .34);\nroughnessFactor = mix(roughnessFactor, .14, puddle);"
          : "float rainCoat = valleyWetness * (0.22 + 0.78 * ledge) * (1.0 - mossMask * 0.88);\nroughnessFactor = mix(roughnessFactor, mix(.40, .88, mossMask), rainCoat * .82);"}`,
      );
    };
    material.customProgramCacheKey = () => isTrail ? "valley-forest-floor-" + mobile : "valley-triplanar-slate";
    return material;
  }
  const groundMaterial = terrainFinish(
    textured({ ...trailMap, map: soilMap }, { vertexColors: true, normalStrength: .6 }), true,
  );
  const rockMaterial = terrainFinish(
    textured(rockMap, { vertexColors: true, bumpScale: 0.058 }), false,
  );
  rockMaterial.color.multiplyScalar(2.25);
  const cliffMaterial = keep(new T.MeshStandardMaterial({
    vertexColors: true, side: T.DoubleSide, roughness: 0.95,
  }));
  const lakeStoneMaterial = keep(new T.MeshStandardMaterial({ color: "#52634a", roughness: 0.97 }));
  const woodMaterial = textured(woodMap, {
    color: 0xc7b4a4,
    normalStrength: .72,
  });
  woodMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.valleyWetness = wetness;
    shader.fragmentShader = "uniform float valleyWetness;\n" + shader.fragmentShader
      .replace("#include <map_fragment>",
        "#include <map_fragment>\nfloat woodVal = dot(diffuseColor.rgb, vec3(.299,.587,.114));\ndiffuseColor.rgb *= mix(.88, 1.08, smoothstep(.08, .36, woodVal));\ndiffuseColor.rgb *= mix(vec3(1.), vec3(.65,.71,.77), valleyWetness);")
      .replace("#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .40, valleyWetness * .82);");
  };
  const photoUniforms = {
    uPhotoTime: { value: 0 },
    uSunClear: { value: 1.0 },
    uWaterLevelY: { value: 0.02 },
  };
  if (!mobile) injectPhotorealForestSurface(groundMaterial, photoUniforms);
  injectPhotorealForestSurface(rockMaterial, photoUniforms);
  injectPhotorealForestSurface(woodMaterial, photoUniforms);
  const barkMaterial = textured(barkMap, {
    color: 0xb4aca0,
    normalStrength: .85,
  });
  barkMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.mossDetailMap = { value: soilMap };
    shader.uniforms.valleyWetness = wetness;
    shader.vertexShader =
      "varying vec3 vBarkWorld;\nvarying vec3 vBarkNormal;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
      vec4 barkPos = vec4(transformed, 1.0);
      vec3 barkNorm = objectNormal;
      #ifdef USE_INSTANCING
        barkPos = instanceMatrix * barkPos;
        barkNorm = mat3(instanceMatrix) * barkNorm;
      #endif
      vBarkWorld = (modelMatrix * barkPos).xyz;
      vBarkNormal = normalize(mat3(modelMatrix) * barkNorm);`,
    );
    shader.fragmentShader =
      "uniform sampler2D mossDetailMap;\nuniform float valleyWetness;\nvarying vec3 vBarkWorld;\nvarying vec3 vBarkNormal;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      float barkGrain = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 barkMoss = texture2D(mossDetailMap, vBarkWorld.xz * 0.55 + vBarkWorld.y * vec2(0.18, 0.27)).rgb;
      float upperFace = smoothstep(0.12, 0.85, vBarkNormal.y);
      float mossGrowth = smoothstep(0.012, 0.088, barkMoss.g - barkMoss.r * 0.65 + upperFace * 0.06);
      float mossPatch = smoothstep(0.032, 0.092, barkMoss.g) * (0.28 + 0.72 * upperFace);
      float lichenSpot = smoothstep(0.062, 0.112, barkMoss.r) * upperFace * 0.35;
      diffuseColor.rgb *= mix(0.80, 1.14, smoothstep(0.08, 0.34, barkGrain));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.35, 0.21), lichenSpot);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.21, 0.09) + barkMoss * 0.45, mossGrowth * mossPatch * 0.72);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.73, 0.78), valleyWetness * (0.55 + 0.45 * upperFace));`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.34, valleyWetness * (0.45 + 0.55 * upperFace));`,
    );
  };
  barkMaterial.customProgramCacheKey = () => "valley-organic-bark-v3";

  if (!mobile) applyAntiTilingMicroDetail(groundMaterial, { microScale: 5.5, microStrength: 0.07 });
  applyAntiTilingMicroDetail(rockMaterial, { microScale: 6.2, microStrength: 0.08 });
  applyAntiTilingMicroDetail(woodMaterial, { microScale: 7.0, microStrength: 0.06 });
  applyAntiTilingMicroDetail(barkMaterial, { microScale: 6.8, microStrength: 0.07 });

  // Asynchronously upgrade core natural materials to 1K CC0 WebP photogrammetry PBR sets
  // (gracefully keeps procedural fallbacks if assets have not been fetched).
  const trackPbrSet = (set) => {
    if (!set) return null;
    keep(set.map);
    keep(set.normalMap);
    keep(set.aoMap);
    return set;
  };
  Promise.all([
    loadPhotogrammetryPbrSet("./assets/pbr/forest_ground", { repeat: 1, anisotropy: 8 }).then(trackPbrSet),
    loadPhotogrammetryPbrSet("./assets/pbr/gravel_trail", { repeat: 1, anisotropy: 8 }).then(trackPbrSet),
    loadPhotogrammetryPbrSet("./assets/pbr/mossy_slate", { repeat: 1, anisotropy: 8 }).then(trackPbrSet),
    loadPhotogrammetryPbrSet("./assets/pbr/weathered_wood", { repeat: 1, anisotropy: 8 }).then(trackPbrSet),
    loadPhotogrammetryPbrSet("./assets/pbr/pine_bark", { repeat: 1, anisotropy: 8 }).then(trackPbrSet),
    loadPhotogrammetryPbrSet("./assets/pbr/temple_stone", { repeat: 1, anisotropy: 8 }).then(trackPbrSet),
  ]).then(([forestGround, gravelTrail, mossySlate, weatheredWood, pineBark, templeStone]) => {
    if (forestGround) {
      groundMaterial.map = forestGround.map;
      groundMaterial.aoMap = forestGround.aoMap;
      groundMaterial.aoMapIntensity = 0.65;
      groundMaterial.userData.floorNormal.value = forestGround.normalMap;
      groundMaterial.userData.floorOrm.value = forestGround.aoMap;
      groundMaterial.needsUpdate = true;
    }
    if (gravelTrail) {
      if (groundMaterial.userData.detailMapUniform) {
        groundMaterial.userData.detailMapUniform.value = gravelTrail.map;
      }
      groundMaterial.normalMap = gravelTrail.normalMap;
      groundMaterial.roughnessMap = gravelTrail.roughnessMap;
      groundMaterial.needsUpdate = true;
    }
    if (mossySlate) {
      applyWorldRockPbr(rockMaterial, mossySlate, wetness, { mobile });
      lakeStoneMaterial.color.set("#b3bf9a").multiplyScalar(1.55);
      applyWorldRockPbr(lakeStoneMaterial, templeStone ?? mossySlate, wetness, { scale: 0.9, mobile });
    }
    if (templeStone || mossySlate) {
      cliffMaterial.color.multiplyScalar(4.6);
      applyWorldRockPbr(cliffMaterial, mossySlate ?? templeStone, wetness, { scale: 0.56, mobile });
    }
    if (weatheredWood) {
      woodMaterial.map = weatheredWood.map;
      woodMaterial.normalMap = weatheredWood.normalMap;
      woodMaterial.normalScale = new T.Vector2(0.78, 0.78);
      woodMaterial.aoMap = weatheredWood.aoMap;
      woodMaterial.aoMapIntensity = 0.68;
      woodMaterial.roughnessMap = weatheredWood.roughnessMap;
      woodMaterial.roughness = 1.0;
      woodMaterial.needsUpdate = true;
    }
    if (pineBark) {
      barkMaterial.map = pineBark.map;
      barkMaterial.normalMap = pineBark.normalMap;
      barkMaterial.normalScale = new T.Vector2(0.92, 0.92);
      barkMaterial.aoMap = pineBark.aoMap;
      barkMaterial.aoMapIntensity = 0.75;
      barkMaterial.roughnessMap = pineBark.roughnessMap;
      barkMaterial.roughness = 1.0;
      barkMaterial.needsUpdate = true;
    }
  });

  let waterScene;
  const impacts = Array.from({ length: 6 }, () => new T.Vector4(0, 0, -100, 0));
  let nextImpact = 0;
  const beadGeometry = keep(new T.SphereGeometry(0.018, 5, 4));
  const beadColors = [];
  for (let i = 0; i < beadGeometry.attributes.normal.count; i++) {
    const normals = beadGeometry.attributes.normal;
    const light = clamp(
      0.73 + normals.getY(i) * 0.2 - normals.getX(i) * 0.12,
      0.45,
      1,
    );
    beadColors.push(light, light, light);
  }
  beadGeometry.setAttribute(
    "color",
    new T.Float32BufferAttribute(beadColors, 3),
  );
  const warmupGroup = new T.Group();
  warmupGroup.name = "prewarmed-water-effects";
  const effectDummy = new T.Object3D();
  const hiddenMatrix = new T.Matrix4().makeScale(0, 0, 0);
  function effectPool(geometry, capacity, color, vertexColors = false) {
    const opacity = new T.InstancedBufferAttribute(
      new Float32Array(capacity),
      1,
    );
    opacity.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute("effectOpacity", opacity);
    const material = keep(
      new T.MeshBasicMaterial({
        color,
        vertexColors,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
    );
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "attribute float effectOpacity;\nvarying float vEffectOpacity;\n" +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvEffectOpacity = effectOpacity;",
      );
      shader.fragmentShader =
        "varying float vEffectOpacity;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.a *= vEffectOpacity;\nif (diffuseColor.a < 0.001) discard;",
      );
    };
    material.customProgramCacheKey = () => "valley-pooled-effect-opacity-v1";
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, hiddenMatrix);
    // Keep the zero-scale pool visible. Three's compile()/compileAsync() visits
    // it, and the first ordinary frame uploads buffers before any interaction.
    warmupGroup.add(mesh);
    return {
      mesh,
      opacity,
      slots: Array.from({ length: capacity }, () => ({ active: false })),
      next: 0,
    };
  }
  const beads = effectPool(beadGeometry, 60, 0xb8e0e0, true);
  function placeEffect(pool, i, x, y, z, scale, opacity) {
    effectDummy.position.set(x, y, z);
    effectDummy.scale.setScalar(scale);
    effectDummy.updateMatrix();
    pool.mesh.setMatrixAt(i, effectDummy.matrix);
    pool.opacity.array[i] = opacity;
  }
  function flushEffects(pool) {
    pool.mesh.instanceMatrix.needsUpdate = true;
    pool.opacity.needsUpdate = true;
  }

  function stonesAtWaterline(scene) {
    const stones = [];
    const matrix = new T.Matrix4(), position = new T.Vector3(), scale = new T.Vector3();
    scene.traverse((mesh) => {
      if (!mesh.isInstancedMesh || mesh.material !== rockMaterial) return;
      mesh.updateWorldMatrix(true, false);
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        matrix.premultiply(mesh.matrixWorld);
        position.setFromMatrixPosition(matrix);
        scale.setFromMatrixScale(matrix);
        const level = (0.04 - position.y) / Math.max(0.001, scale.y);
        if (level < bounds.min.y || level > bounds.max.y) continue;
        const margin = Math.abs(position.x - riverX(position.z)) - riverHalfWidth(position.z);
        const waist = (2 * level - bounds.max.y - bounds.min.y) / (bounds.max.y - bounds.min.y);
        const radius = Math.min(2.15, Math.sqrt(scale.x * scale.z * Math.max(0, 1 - waist * waist)));
        if (radius > 0.32 && margin < radius * 0.9) stones.push({ x: position.x, z: position.z, radius });
      }
    });
    return stones;
  }

  function water(scene, lamps) {
    waterScene = scene;
    scene.add(warmupGroup);
    const positions = [],
      depths = [],
      sections = [],
      currents = [],
      disturbances = [],
      indices = [];
    const stones = stonesAtWaterline(scene);
    const falls = waterfalls.map(([z, width]) => ({ ...waterfallFoot(z, width), width }));
    const seam = -worldEdge.north + 13;
    const northRows = 290;
    const southRows = Math.ceil((riverEnd - seam) / .62);
    const along = northRows + southRows,
      across = 36;
    const northStep = (seam - riverStart) / northRows;
    const southStep = (riverEnd - seam) / southRows;
    let travel = 0;
    for (let j = 0; j <= along; j++) {
      const z = j <= northRows ? riverStart + j * northStep : seam + (j - northRows) * southStep;
      const width = Math.max(0.04, riverHalfWidth(z) + 0.55);
      const bend = riverX(z + 0.5) - riverX(z - 0.5);
      const course = Math.hypot(bend, 1);
      const tx = bend / course, tz = 1 / course;
      const centerSpeed = (0.40 + 0.41 * clamp((8.5 - width) / 4.7, 0, 1)) * (1 - .73 * lakeStillness(z));
      // Integrating travel time keeps moving patterns continuous through a change
      // of channel width, even when the game has been left open for hours.
      if (j) travel += (j <= northRows ? northStep : southStep) * course * 0.60 / centerSpeed;
      const localStones = stones.filter((stone) => Math.abs(z - stone.z) < 6.7 * stone.radius);
      for (let i = 0; i <= across; i++) {
        const offset = ((i / across) * 2 - 1) * width;
        const x = riverX(z) + offset;
        positions.push(x, waterLevel, z);
        const depth = waterLevel - ground(x, z);
        depths.push(depth);
        sections.push(offset, bend);
        let cross = offset, sideFlow = 0, forward = 1, wake = 0;
        for (const stone of localStones) {
          const dx = x - stone.x, dzRock = z - stone.z, r = stone.radius;
          const acrossRock = (dx * tz - dzRock * tx) / r;
          const pastRock = (dx * tx + dzRock * tz) / r;
          const radius2 = acrossRock * acrossRock + pastRock * pastRock;
          if (radius2 > 44) continue;
          // Stream function and velocity of flow past a round obstacle, blended
          // into the undisturbed channel outside a few rock diameters.
          const inverseR2 = 1 / Math.max(1, radius2);
          const influence = inverseR2 * clamp((20 - radius2) / 12, 0, 1);
          cross -= acrossRock * r * influence * course;
          sideFlow -= 2 * pastRock * acrossRock * influence * inverseR2;
          forward += (acrossRock * acrossRock - pastRock * pastRock) * influence * inverseR2;
          if (pastRock > -0.30) {
            const wakeLength = clamp(1 - Math.max(0, pastRock) / 6, 0, 1);
            const wing = (Math.abs(acrossRock) - 0.85 - pastRock * 0.13) / (0.48 + Math.max(0, pastRock) * 0.085);
            wake = Math.max(wake, wakeLength * Math.exp(-wing * wing));
          }
        }
        const speed = centerSpeed * (0.30 + 0.70 * clamp(depth / 0.78, 0, 1));
        forward = clamp(forward, 0.24, 1.65);
        sideFlow = clamp(sideFlow, -0.85, 0.85);
        currents.push(cross, travel, (forward * tx + sideFlow * tz) * speed,
          (forward * tz - sideFlow * tx) * speed);

        let fallDistance = 8, foamCore = 0, foamTrail = 0;
        for (const foot of falls) {
          const dx = x - foot.x, dzFall = z - foot.z;
          if (Math.abs(dx) > 7 || Math.abs(dzFall) > 8) continue;
          const d = Math.hypot(dx, Math.max(0, Math.abs(dzFall) - foot.width * 0.52));
          fallDistance = Math.min(fallDistance, d);
          foamCore = Math.max(foamCore, Math.exp(-d * d / (0.25 + foot.width * 0.42)));
          // The fall first pushes off the rock face, then the river carries the foam away.
          const trailing = Math.max(0, dzFall);
          const streamX = tx / tz * trailing - 0.86 * (1 - Math.exp(-trailing * 1.22));
          const crossTail = (dx - streamX) / (0.42 + foot.width * 0.49 + trailing * 0.10);
          const tail = Math.exp(-crossTail * crossTail - trailing * 0.58);
          foamTrail = Math.max(foamTrail, tail * clamp((dzFall + 0.25) * 1.6, 0, 1));
        }
        disturbances.push(wake, fallDistance, foamCore, foamTrail);
      }
    }
    for (let j = 0; j < along; j++) {
      for (let i = 0; i < across; i++) {
        const a = j * (across + 1) + i,
          b = a + across + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const geometry = keep(new T.BufferGeometry());
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute(
      "riverDepth",
      new T.Float32BufferAttribute(depths, 1),
    );
    geometry.setAttribute("riverSection", new T.Float32BufferAttribute(sections, 2));
    geometry.setAttribute("riverCurrent", new T.Float32BufferAttribute(currents, 4));
    geometry.setAttribute("riverDisturbance", new T.Float32BufferAttribute(disturbances, 4));
    geometry.setIndex(indices);
    const material = keep(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: true,
        defines: {
          WATER_LAMPS: lamps.length,
          ...(mobile ? { MOON_LAKE_Z: moonLakeZ.toFixed(1) } : {}),
          ...(mirror?.isCubeReflection
            ? { VALLEY_CUBE_REFLECTION: 1 }
            : mirror ? { VALLEY_SCENE_REFLECTION: 1 } : {}),
        },
        uniforms: {
          ...T.UniformsUtils.clone(T.UniformsLib.fog),
          clock: time,
          impacts: { value: impacts },
          lampPositions: { value: lamps.map(([x, y, z, light]) => new T.Vector4(x, y, z, light)) },
          panorama: { value: horizon },
          panoramaHeading: { value: skyHeading },
          sunDirection: atmosphereUniforms?.uSunDirection ?? { value: sunDirection },
          uSkyCool: atmosphereUniforms?.uSkyCool ?? { value: new T.Vector3(0.57, 0.87, 1.37) },
          uSkyWarm: atmosphereUniforms?.uSkyWarm ?? { value: new T.Vector3(1.13, 0.83, 1.18) },
          uSunTint: atmosphereUniforms?.uSunTint ?? { value: new T.Vector3(1.0, 0.64, 0.37) },
          uSkyHorizon: atmosphereUniforms?.uSkyHorizon ?? { value: new T.Vector3(0.20, 0.26, 0.29) },
          uFogColor: atmosphereUniforms?.uFogColor ?? { value: new T.Color("#94a7ae") },
          uStarStrength: atmosphereUniforms?.uStarStrength ?? { value: 0.0 },
          uSkyTime: atmosphereUniforms?.uSkyTime ?? { value: 0.0 },
          uCloudCover: atmosphereUniforms?.uCloudCover ?? { value: 0.28 },
          uCloudDarkness: atmosphereUniforms?.uCloudDarkness ?? { value: 0.02 },
          uCloudPhase: atmosphereUniforms?.uCloudPhase ?? { value: 0.0 },
          uFogVeil: atmosphereUniforms?.uFogVeil ?? { value: 0.0 },
          uRainStrength: atmosphereUniforms?.uRainStrength ?? { value: 0.0 },
          uLightningFlash: atmosphereUniforms?.uLightningFlash ?? { value: 0.0 },
          uLightningDir: atmosphereUniforms?.uLightningDir ?? { value: new T.Vector3(0.24, 0.27, -0.93).normalize() },
          uShaderDetail: atmosphereUniforms?.uShaderDetail ?? { value: 1.0 },
          uLampScale: atmosphereUniforms?.uLampScale ?? { value: 1.0 },
          ...(mobile && {
            rippleNormal: { value: keep(createWaterRippleNormal()) },
            waterEnvMap, uWaterEnvSize, uWaterEnvIntensity,
            uWeatherClear: atmosphereUniforms?.uWeatherClear ?? { value: 1.0 },
          }),
          ...(mirror && {
            ...(mirror.isCubeReflection
              ? { mirrorCube: { value: mirror.envTexture } }
              : { mirrorMap: { value: mirror.texture }, mirrorMatrix: { value: mirror.matrix } }),
            mirrorReady: mirror.ready,
          }),
        },
        vertexShader: `
        attribute float riverDepth;
        attribute vec2 riverSection;
        attribute vec4 riverCurrent;
        attribute vec4 riverDisturbance;
        varying vec4 vCurrent;
        varying vec4 vDisturbance;
        varying float vDepth;
        varying vec2 vSection;
        varying vec3 vWorld;
        #ifdef VALLEY_SCENE_REFLECTION
          uniform mat4 mirrorMatrix;
          varying vec4 vMirror;
        #endif
        #include <fog_pars_vertex>
        void main() {
          vDepth = riverDepth;
          vSection = riverSection;
          vCurrent = riverCurrent;
          vDisturbance = riverDisturbance;
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          #ifdef VALLEY_SCENE_REFLECTION
            vMirror = mirrorMatrix * vec4(vWorld, 1.0);
          #endif
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
        fragmentShader: mobile ? mobileWaterFragment : `
        uniform float clock;
        uniform float uLampScale;
        uniform float uRainStrength;
        ${skyShader}
        uniform vec4 impacts[6];
        uniform vec4 lampPositions[WATER_LAMPS];
        varying vec4 vCurrent;
        varying vec4 vDisturbance;
        varying float vDepth;
        varying vec2 vSection;
        varying vec3 vWorld;
        #ifdef VALLEY_CUBE_REFLECTION
          uniform samplerCube mirrorCube;
          uniform float mirrorReady;
        #endif
        #ifdef VALLEY_SCENE_REFLECTION
          uniform sampler2D mirrorMap;
          uniform mat4 mirrorMatrix;
          uniform float mirrorReady;
          varying vec4 vMirror;
        #endif
        #include <fog_pars_fragment>
        float hash(vec2 p) {
          vec3 digits = fract(vec3(p.xyx) * 0.1031);
          digits += dot(digits, digits.yzx + 33.33);
          return fract((digits.x + digits.y) * digits.z);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                     mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
        }
        void main() {
          if (vDepth <= 0.0) discard;
          vec3 toEye = cameraPosition - vWorld;
          float distanceToEye = length(toEye);
          vec3 view = toEye / max(distanceToEye, 0.0001);

          // Vary speed along the pool without stretching the wave pattern over time.
          float speed = mix(0.30, 0.50, smoothstep(0.12, 0.82, vDepth));
          vec2 current = vec2(vCurrent.x, vCurrent.y - clock * 0.60);
          float calm = noise(current * vec2(0.35, 0.17));
          float drift = noise(current * vec2(0.79, 0.43) + vec2(0.0, 19.4));
          float gust = smoothstep(0.15, 0.90, calm);
          float a = dot(current, vec2(0.77, 2.48)) + calm * 2.75;
          float b = dot(current, vec2(-2.51, 4.31)) + drift * 4.6 - clock * 0.41;
          vec2 crosswind = current * vec2(1.8, 0.91);
          float rippleField = noise(crosswind + vec2(clock * 0.05, 9.6));
          float c = dot(current, vec2(6.51, 13.42)) + calm * 6.0 + drift * 2.8
            + rippleField * 6.9 - clock * speed;
          float fine = 1.0 - smoothstep(0.56, 2.10, fwidth(c));
          float stillness = exp(-pow(abs(vWorld.z - ${moonLakeZ}.0) / 9.0, 2.0));
          vec2 slope = vec2(0.006, 0.021) * sin(a) * (0.34 + gust * 0.86)
            + vec2(-0.021, 0.034) * cos(b) * drift
            + vec2(0.014, 0.031) * sin(c) * fine * gust;
          // The waves are measured across the channel, so their normals turn with its bends.
          slope.y -= slope.x * vSection.y;
          slope += vCurrent.zw * (0.025 + 0.07 * vDisturbance.x) * sin(vCurrent.y * 8.0 - clock * 4.8 + drift * 4.3);
          slope *= mix(1.0, .24, stillness);

          // A traveling wave packet perturbs the same normal as the water and mirror.
          float contactSheen = 0.0;
          for (int i = 0; i < 6; i++) {
            float age = clock - impacts[i].z;
            if (age < 0.0 || age > 2.75) continue;
            vec2 fromContact = vWorld.xz - impacts[i].xy;
            float radius = length(fromContact);
            float waveFront = radius - age * 1.26 - 0.045;
            float width = 0.09 + age * 0.22;
            float amplitude = (1.0 - smoothstep(width * 0.25, width, abs(waveFront)))
              * exp(-age * 1.15) * impacts[i].w;
            float crest = cos(waveFront * 22.0);
            slope += (fromContact / max(radius, 0.075)) * crest * amplitude * 0.164;
            contactSheen += amplitude * pow(max(0.0, -crest), 4.0);
          }

          // Procedural concentric raindrop ripples across the creek & Moon Lake during rain/thunder.
          float maxRainDist = uShaderDetail < 0.45 ? 16.0 : 34.0;
          if (uRainStrength > 0.015 && distanceToEye < maxRainDist) {
            float rainFade = uRainStrength * (1.0 - smoothstep(maxRainDist * 0.42, maxRainDist, distanceToEye));
            for (int rLayer = 0; rLayer < 2; rLayer++) {
              if (rLayer == 1 && uShaderDetail < 0.45) break;
              float scale = rLayer == 0 ? 1.55 : 2.35;
              vec2 rp = vWorld.xz * scale + vec2(float(rLayer) * 13.7, float(rLayer) * 29.3);
              vec2 cell = floor(rp);
              vec2 frac = fract(rp) - 0.5;
              float rnd = hash(cell + vec2(float(rLayer) * 7.1, 3.3));
              float cycle = fract(clock * (1.15 + rnd * 0.55) + rnd * 9.7);
              vec2 center = (vec2(hash(cell + 19.3), hash(cell + 41.9)) - 0.5) * 0.54;
              vec2 diff = frac - center;
              float distR = length(diff);
              float ringR = cycle * 0.46;
              float ringEnv = (1.0 - smoothstep(0.0, 0.095, abs(distR - ringR))) * (1.0 - cycle) * smoothstep(0.0, 0.08, cycle);
              float wave = sin((distR - ringR) * 62.0) * ringEnv * rainFade;
              slope += (diff / max(distR, 0.02)) * wave * 0.135;
              contactSheen += ringEnv * rainFade * 0.22;
            }
          }

          vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
          float facing = clamp(dot(normal, view), 0.0, 1.0);
          float fresnel = mix(0.045, 0.985, pow(1.0 - facing, 2.28));
          vec3 submergedRay = refract(-view, normal, 0.751);
          float through = vDepth / max(0.38, -submergedRay.y);
          float depthTint = 1.0 - exp(-through * 1.18);
          vec3 transmitted = mix(vec3(0.066, 0.168, 0.131),
            vec3(0.010, 0.047, 0.052), depthTint);

          // Project the dual-layer caustics and riverbed pebble relief along the refracted ray.
          vec2 bed = vWorld.xz + submergedRay.xz * through;
          float pebble = noise(bed * 6.8) * 0.5 + noise(bed * 14.5 + vec2(3.1, 7.4)) * 0.5;
          vec2 lenses1 = bed * vec2(5.3, 6.7) + vec2(sin(bed.y * 3.4 - clock * 0.42),
            cos(bed.x * 3.1 + clock * 0.36)) * 1.6;
          vec2 lenses2 = bed * vec2(7.9, 5.1) + vec2(cos(bed.y * 2.9 + clock * 0.38),
            sin(bed.x * 3.8 - clock * 0.44)) * 1.3;
          float focus1 = abs(sin(lenses1.x + clock * 0.25) + 0.85 * sin(lenses1.y));
          float focus2 = abs(sin(lenses2.x - clock * 0.22) + 0.80 * cos(lenses2.y));
          float caustic = (1.0 - smoothstep(0.0, 0.14 + fwidth(focus1), focus1)) * 0.65
            + (1.0 - smoothstep(0.0, 0.13 + fwidth(focus2), focus2)) * 0.50;
          float bottomLight = (1.0 - smoothstep(0.16, 1.05, through))
            * smoothstep(0.032, 0.13, vDepth) * (1.0 - smoothstep(9.0, 22.0, distanceToEye));
          transmitted += vec3(0.014, 0.018, 0.012) * (pebble - 0.5) * bottomLight;
          transmitted += uSunTint * vec3(0.078, 0.105, 0.088) * caustic * bottomLight
            * smoothstep(0.24, 0.78, drift) * (1.0 - 0.65 * uStarStrength);

          vec3 reflected = reflect(-view, normal);
          // Procedural 3-layer raindrop ripples across the entire lake & creek (0 extra draw calls)
          if (uRainStrength > 0.02) {
            vec2 ruv = vWorld.xz * 0.42;
            vec2 rPerturb = vec2(0.0);
            for (int r = 0; r < 3; r++) {
              float rf = float(r);
              vec2 cell = floor(ruv + rf * 3.7);
              vec2 f = fract(ruv + rf * 3.7) - 0.5;
              float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
              float age = fract(clock * (0.95 + h * 0.35) + h + rf * 0.33);
              float d = length(f);
              float ring = sin((d - age * 0.48) * 38.0) * exp(-d * 9.0) * (1.0 - age) * smoothstep(0.0, 0.08, age);
              rPerturb += normalize(f + vec2(0.0001)) * ring;
            }
            normal = normalize(normal + vec3(rPerturb.x, 0.0, rPerturb.y) * uRainStrength * 0.22);
            reflected = reflect(-view, normal);
          }
          vec3 reflection = skyRadiance(reflected) * vec3(0.86, 0.93, 0.95);
          float sunVisibility = 1.0;
          #ifdef VALLEY_CUBE_REFLECTION
            if (mirrorReady > 0.0) {
              vec3 cubeCol = textureCube(mirrorCube, vec3(reflected.x, max(0.02, reflected.y), reflected.z)).rgb;
              float cubeLum = dot(cubeCol, vec3(0.2126, 0.7152, 0.0722));
              cubeCol = max(vec3(0.0), mix(vec3(cubeLum), cubeCol, 1.06));
              reflection = mix(reflection, cubeCol * vec3(0.88, 0.94, 0.96), 0.72 * mirrorReady);
              sunVisibility = mix(1.0, smoothstep(0.02, 0.45, cubeLum), 0.65 * mirrorReady);
            }
          #endif
          #ifdef VALLEY_SCENE_REFLECTION
            if (mirrorReady > 0.0 && vMirror.w > 0.001) {
              // Project a point along the bent ray in the mirror camera. This keeps a
              // trunk's reflection attached to its bank as the player turns or looks down.
              vec3 flatRay = reflect(-view, vec3(0.0, 1.0, 0.0));
              vec4 bentPoint = vMirror + mirrorMatrix * vec4((reflected - flatRay) * min(5.0, distanceToEye * 0.30), 0.0);
              vec2 mirrorUV = bentPoint.xy / max(0.001, bentPoint.w);
              vec2 border = min(mirrorUV, 1.0 - mirrorUV);
              float covered = smoothstep(0.001, 0.032, min(border.x, border.y));
              if (covered > 0.0) {
                vec2 blur = vec2(0.0003, 0.0025) * (0.24 + gust * 1.2);
                vec3 mirrorColor = texture2D(mirrorMap, mirrorUV).rgb * 0.66
                  + texture2D(mirrorMap, mirrorUV - blur).rgb * 0.17
                  + texture2D(mirrorMap, mirrorUV + blur).rgb * 0.17;
                float luminance = dot(mirrorColor, vec3(0.2126, 0.7152, 0.0722));
                mirrorColor = max(vec3(0.0), mix(vec3(luminance), mirrorColor, 1.08));
                reflection = mix(reflection, mirrorColor * vec3(0.86, 0.93, 0.95),
                  covered * mirrorReady);
                // A dark cliff or canopy in the actual mirror interrupts the sun path.
                sunVisibility = mix(1.0, smoothstep(0.018, 0.43, luminance), covered);
              }
            }
          #endif
          vec3 result = mix(transmitted, reflection, fresnel);
          // Capillary crests resolve into short horizontal dashes near the eye.
          // Below one pixel they integrate to their average brightness.
          vec2 towardSun = normalize(sunDirection.xz);
          float glintPhase = dot(vWorld.xz, towardSun) * 23.0 + 4.1 * drift
            + 7.8 * rippleField - clock * 0.91;
          float resolved = 1.0 - smoothstep(0.42, 2.45, fwidth(glintPhase));
          float caps = mix(0.24, smoothstep(0.34, 0.96, cos(glintPhase)), resolved);
          float dashes = caps * smoothstep(0.20, 0.77, drift + 0.21 * sin(c) * fine);
          vec3 sunHalf = normalize(sunDirection + view);
          vec2 slopeError = sunHalf.xz - normal.xz;
          float alongSun = dot(slopeError, towardSun);
          float crossSun = dot(slopeError, vec2(-towardSun.y, towardSun.x));
          float sunLobe = 158.0 * alongSun * alongSun + 860.0 * crossSun * crossSun;
          float sunPath = exp2(-0.24 * sunLobe) * 0.13
            + exp2(-sunLobe) * (0.10 + 2.70 * dashes);
          result += uSunTint * vec3(1.0, 0.88, 0.76) * sunPath * sunVisibility * mix(1.0, 0.36, uStarStrength);

          // Specular paths use the positions of the bridge and bank lanterns. The
          // lower-cost panorama mode on touch devices gets the same local lights.
          float lampPath = 0.0;
          for (int i = 0; i < WATER_LAMPS; i++) {
            vec3 toLamp = lampPositions[i].xyz - vWorld;
            float range2 = dot(toLamp, toLamp);
            if (range2 > 160.0) continue;
            vec2 heading = toLamp.xz / max(0.01, length(toLamp.xz));
            vec2 error = normalize(normalize(toLamp) + view).xz - normal.xz;
            float sideways = dot(error, vec2(-heading.y, heading.x));
            float lengthwise = dot(error, heading);
            float lobe = exp2(-660.0 * sideways * sideways - 75.0 * lengthwise * lengthwise);
            lampPath += lobe * lampPositions[i].w / (2.5 + range2 * 0.36)
              * (1.0 - smoothstep(100.0, 160.0, range2));
          }
          result += vec3(1.0, 0.49, 0.17) * lampPath * (0.08 + 1.95 * dashes) * uLampScale;

          // Pulsing shoreline lace & boulder/waterfall wake foam.
          float wash = 0.018 + drift * 0.052 + sin(clock * 1.45 + vWorld.z * 1.1) * 0.011;
          float edge = 1.0 - smoothstep(0.016, 0.078, abs(vDepth - wash));
          float lacyFoam = smoothstep(0.56, 0.82,
            noise(current * vec2(5.4, 9.2)) + 0.32 * noise(current * vec2(12.0, 18.0)));
          float trailing = noise(vec2(vCurrent.x * 5.8, vCurrent.y * 3.1 - clock * 1.75));
          float wakeLace = smoothstep(0.42, 0.80,
            trailing + 0.22 * noise(vec2(vCurrent.x * 13.0, vCurrent.y * 7.5 - clock * 2.4)));
          float riffle = wakeLace * (vDisturbance.x * 0.48 + vDisturbance.w * 0.68);
          float boilRing = 0.5 + 0.5 * sin(vDisturbance.y * 16.0 - clock * 6.2);
          float impact = vDisturbance.z * (0.42 + 0.44 * boilRing);
          float foam = riffle + impact + edge * lacyFoam * (0.14 + gust * 0.22);
          vec3 foamTint = mix(vec3(0.62, 0.82, 0.90), uSunTint * 0.85 + vec3(0.25), 0.18 * (1.0 - uStarStrength));
          result += foamTint * foam;
          result += vec3(0.58, 0.77, 0.88) * contactSheen * (0.12 + fresnel * 0.14);
          result *= mix(0.84, 1.0, smoothstep(0.0, 0.15, vDepth));
          float opacity = mix(0.14 + depthTint * 0.73, 0.995, fresnel);
          opacity += foam * 0.74;
          opacity *= smoothstep(0.004, 0.081, vDepth);
          // A few windfalls drift through the sheltered lily beds. Their shapes
          // are drawn in the water pass so they can neither z-fight nor float over a rock.
          vec2 footprint = fwidth(vWorld.xz);
          if (distanceToEye < 19.0 && vWorld.z > 4.0 && vWorld.z < 33.0) {
            vec2 driftCoord = vec2(vSection.x + 0.09 * sin(clock * 0.24 + vWorld.z),
              vWorld.z - clock * 0.095) / 1.48;
            vec2 cell = floor(driftCoord);
            float seed = hash(cell + 64.8);
            if (seed < 0.37) {
              vec2 center = 0.19 + 0.62 * vec2(hash(cell + 8.5), hash(cell + 36.7));
              vec2 offset = (fract(driftCoord) - center) * 1.48;
              float angle = seed * 17.0 + 0.28 * sin(clock * 0.35 + seed * 23.0);
              vec2 axis = vec2(cos(angle), sin(angle));
              vec2 p = vec2(dot(offset, axis), dot(offset, vec2(-axis.y, axis.x)));
              p /= vec2(0.070, 0.031);
              p.y = (p.y + p.x * p.x * 0.22) / clamp(1.0 + p.x * 0.29, 0.56, 1.44);
              float feather = clamp(max(footprint.x, footprint.y) * 16.0, 0.09, 0.92);
              float petal = 1.0 - smoothstep(1.0 - feather, 1.0 + feather, length(p));
              petal *= smoothstep(4.0, 7.0, vWorld.z) * (1.0 - smoothstep(29.0, 33.0, vWorld.z))
                * (1.0 - smoothstep(12.0, 19.0, distanceToEye)) * smoothstep(0.06, 0.25, vDepth);
              vec3 blush = mix(vec3(0.48, 0.23, 0.17), vec3(0.88, 0.70, 0.52),
                smoothstep(-0.9, 0.62, p.x - abs(p.y) * 0.4));
              result = mix(result, blush, petal);
              opacity = mix(opacity, 1.0, petal);
            }
          }
          gl_FragColor = vec4(result, opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      }),
    );
    const water = new T.Group();
    const reaches = [];
    if (mobile) {
      for (let row = 0; row < along; row += 72) reaches.push([row, Math.min(row + 72, along)]);
    } else {
      reaches.push([0, northRows], [northRows, along]);
    }
    for (const [first, last] of reaches) {
      const reach = keep(new T.BufferGeometry());
      const stride = across + 1, begin = first * stride, end = (last + 1) * stride;
      for (const [name, attribute] of Object.entries(geometry.attributes)) {
        const size = attribute.itemSize;
        reach.setAttribute(name, new T.BufferAttribute(attribute.array.subarray(begin * size, end * size), size));
      }
      reach.setIndex(indices.slice(first * across * 6, last * across * 6).map(index => index - begin));
      const mesh = new T.Mesh(reach, material);
      mesh.renderOrder = 2;
      if (mirror && !mobile) {
        // Bounds use the original vertices. Overlap the end row so every triangle is covered.
        const position = reach.getAttribute("position");
        const point = new T.Vector3();
        mesh.userData.reflectionBounds = [];
        for (let row = first; row < last; row += 12) {
          const box = new T.Box3();
          const endRow = Math.min(row + 12, last);
          for (let i = (row - first) * stride; i < (endRow - first + 1) * stride; i++) {
            box.expandByPoint(point.fromBufferAttribute(position, i));
          }
          mesh.userData.reflectionBounds.push(box.expandByScalar(.001));
        }
      }
      water.add(mesh);
    }
    scene.add(water);
    return water;
  }
  const skipStoneMesh = new T.Mesh(
    keep(new T.IcosahedronGeometry(0.065, 1).scale(1.25, 0.35, 1.05)),
    keep(new T.MeshStandardMaterial({ color: 0x6f7b82, roughness: 0.55 })),
  );
  skipStoneMesh.visible = false;
  warmupGroup.add(skipStoneMesh);
  const skipState = {
    active: false,
    age: 0,
    bounces: 0,
    sx: 0, sz: 0,
    vx: 0, vz: 0,
  };

  function spawnSplashBeads(x, z, count, scaleMul = 1.0) {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const speed = (0.15 + random() * 0.55) * scaleMul;
      const index = beads.next;
      beads.next = (beads.next + 1) % beads.slots.length;
      const bead = beads.slots[index];
      bead.active = true;
      bead.x = x;
      bead.y = 0.08;
      bead.z = z;
      bead.scale = (0.6 + random() * 0.8) * scaleMul;
      bead.age = 0;
      bead.vx = Math.cos(angle) * speed;
      bead.vz = Math.sin(angle) * speed;
      bead.vy = (0.65 + random() * 0.75) * scaleMul;
      placeEffect(beads, index, x, bead.y, z, bead.scale, 0.7);
    }
    flushEffects(beads);
  }

  function pulse(x, z, strength) {
    if (!waterScene) return;
    impacts[nextImpact].set(x, z, time.value, strength);
    nextImpact = (nextImpact + 1) % impacts.length;
  }
  function ripple(x, z, fromX = null, fromZ = null, { skipStone = true, count = 3 } = {}) {
    if (!waterScene) return;
    pulse(x, z, skipStone ? 1 : 0.42);
    spawnSplashBeads(x, z, skipStone ? 10 : 4, skipStone ? 1 : 0.55);
    if (!skipStone) return;
    const rx = riverX(z);
    const half = Math.max(0.8, riverHalfWidth(z) - 0.5);
    const dirX = fromX !== null ? x - fromX : Math.sign(rx - x);
    const dirZ = fromZ !== null ? z - fromZ : 0.25;
    const len = Math.max(0.01, Math.hypot(dirX, dirZ));
    skipState.active = true;
    skipState.age = 0;
    skipState.bounces = 0;
    skipState.count = count;
    skipState.crossBay = count !== 3 || Math.abs(z - 18) < 7.5;
    skipState.sx = clamp(x, rx - half, rx + half);
    skipState.sz = z;
    skipState.vx = (dirX / len) * 3.1;
    skipState.vz = (dirZ / len) * 3.1;
    skipStoneMesh.visible = true;
    skipStoneMesh.position.set(skipState.sx, 0.14, skipState.sz);
  }
  function update(t, dt) {
    photoUniforms.uPhotoTime.value = t;
    time.value = t;
    if (skipState.active && dt > 0) {
      skipState.age += dt;
      const hopDuration = 0.26;
      const hopIndex = Math.floor(skipState.age / hopDuration);
      const frac = (skipState.age % hopDuration) / hopDuration;
      let px = skipState.sx + skipState.vx * skipState.age;
      const pz = skipState.sz + skipState.vz * skipState.age;
      const maxHalf = riverHalfWidth(pz) - 0.3;
      if (skipState.crossBay) px = clamp(px, riverX(pz) - maxHalf + .04, riverX(pz) + maxHalf - .04);
      if (hopIndex >= skipState.count || Math.abs(px - riverX(pz)) > maxHalf) {
        skipState.active = false;
        skipStoneMesh.visible = false;
      } else {
        const arc = Math.sin(frac * Math.PI) * (0.22 * Math.pow(.79, hopIndex));
        skipStoneMesh.position.set(px, 0.055 + arc, pz);
        skipStoneMesh.rotation.y += dt * 16;
        if (hopIndex > skipState.bounces) {
          skipState.bounces = hopIndex;
          const strength = 0.85 * Math.pow(0.65, hopIndex);
          pulse(px, pz, strength);
          spawnSplashBeads(px, pz, 6, 0.78);
        }
      }
    }
    let dirtyBeads = false;
    for (let i = 0; i < beads.slots.length; i++) {
      const bead = beads.slots[i];
      if (!bead.active) continue;
      dirtyBeads = true;
      bead.age += dt;
      bead.vy -= dt * 3.7;
      bead.x += bead.vx * dt;
      bead.z += bead.vz * dt;
      bead.y += bead.vy * dt;
      placeEffect(
        beads,
        i,
        bead.x,
        bead.y,
        bead.z,
        bead.scale,
        clamp(0.78 - bead.age * 1.1, 0, 0.7),
      );
      if (bead.y < 0.055 || bead.age > 0.8) {
        bead.active = false;
        beads.opacity.array[i] = 0;
        beads.mesh.setMatrixAt(i, hiddenMatrix);
      }
    }
    if (dirtyBeads) flushEffects(beads);
  }
  return {
    groundMaterial,
    photoUniforms,
    frost,
    updateClimate,
    surfaceState: () => ({ wetness:wetness.value, frost:frost.value }),
    rockMaterial,
    cliffMaterial,
    lakeStoneMaterial,
    woodMaterial,
    barkMaterial,
    archTextures,
    archPbr,
    water,
    setWaterEnvironment,
    update,
    ripple,
    pulse,
    warmupGroup,
  };
}
