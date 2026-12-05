import { paths, riverStart, riverX, riverHalfWidth, ground, rng, canopyRoute, creekStones, lakeBoardwalk, lakePavilion, worldEdge as edge } from "./terrain.js";
import { getMapTargets, navigationPoint } from "./map-targets.js";

const step = 2;
let survey;

function traceContours() {
  const columns = Math.ceil((edge.east - edge.west) / step);
  const rows = Math.ceil((edge.south - edge.north) / step);
  const heights = Array.from({ length: rows + 1 }, (_, iz) =>
    Array.from({ length: columns + 1 }, (_, ix) =>
      ground(edge.west + ix * step, edge.north + iz * step),
    ),
  );
  const fine = new Path2D();
  const index = new Path2D();
  for (let level = 1; level <= 25; level++) {
    const path = level % 5 === 0 ? index : fine;
    for (let iz = 0; iz < rows; iz++) {
      for (let ix = 0; ix < columns; ix++) {
        const a = heights[iz][ix];
        const b = heights[iz][ix + 1];
        const c = heights[iz + 1][ix + 1];
        const d = heights[iz + 1][ix];
        const u = edge.west + ix * step;
        const v = edge.north + iz * step;
        const crossings = [];
        const edgePoint = (p, q, x1, z1, x2, z2) => {
          if ((p < level) === (q < level)) return;
          const t = (level - p) / (q - p);
          crossings.push([u + x1 + (x2 - x1) * t, v + z1 + (z2 - z1) * t]);
        };
        edgePoint(a, b, 0, 0, step, 0);
        edgePoint(b, c, step, 0, step, step);
        edgePoint(c, d, step, step, 0, step);
        edgePoint(d, a, 0, step, 0, 0);
        for (let j = 1; j < crossings.length; j += 2) {
          path.moveTo(...crossings[j - 1]);
          path.lineTo(...crossings[j]);
        }
      }
    }
  }
  return { fine, index };
}

export function drawMap(canvas, player = null, overview = false, options) {
  const journal = options?.paper === true;
  const { width: w, height: h } = options?.compact
    ? { width: canvas.clientWidth, height: canvas.clientHeight }
    : canvas.getBoundingClientRect();
  if (!w || !h) return { targets: [] };
  const scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const c = canvas.getContext("2d");
  c.scale(scale, scale);
  const pad = options?.compact ? 6 : 14;
  const width = edge.east - edge.west, height = edge.south - edge.north;
  const s = Math.max(.01, Math.min((w - pad * 2) / width, (h - pad * 2) / height));
  const left = (w - width * s) / 2, top = (h - height * s) / 2;
  const point = (x, z) => [left + (x - edge.west) * s, top + (z - edge.north) * s];
  const toWorld = (u, v) => ({ x: edge.west + (u - left) / s, z: edge.north + (v - top) / s });

  const paper = c.createLinearGradient(0, 0, w, h);
  paper.addColorStop(0, journal ? "#f6edd7" : "#223835");
  paper.addColorStop(0.59, journal ? "#f1e2c7" : "#293d3a");
  paper.addColorStop(1, journal ? "#f6ebd7" : "#252f3a");
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  if (journal) {
    const pigment = rng(773);
    for (let index = 0; index < 720; index++) {
      c.fillStyle = pigment() > .54 ? "#79583c12" : "#fff9e980";
      c.fillRect(pigment() * w, pigment() * h, .7 + pigment() * 2, .7);
    }
  }

  function line(points, color, width, dash = []) {
    c.beginPath();
    points.forEach(([u, v], i) => c[i ? "lineTo" : "moveTo"](u, v));
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  // Elevation contours come from the same heightfield as the walkable valley.
  survey ??= traceContours();
  c.save();
  c.translate(...point(0, 0));
  c.scale(s, s);
  c.strokeStyle = journal ? "#ad794e48" : "#a9beb249";
  c.lineWidth = 0.6 / s;
  c.stroke(survey.fine);
  c.strokeStyle = journal ? "#66797b7d" : "#c7be9e82";
  c.lineWidth = 0.9 / s;
  c.stroke(survey.index);
  c.restore();

  for (let x = Math.ceil(edge.west / 20) * 20; !journal && x < edge.east; x += 20) {
    line([point(x, edge.north), point(x, edge.south)], "#aac1b321", 0.6);
  }
  for (let z = Math.ceil(edge.north / 20) * 20; !journal && z < edge.south; z += 20) {
    line([point(edge.west, z), point(edge.east, z)], "#aac1b321", 0.6);
  }

  const stream = [], westBank = [], eastBank = [];
  for (let z = riverStart; z <= edge.south; z++) {
    const center = riverX(z), halfWidth = riverHalfWidth(z);
    stream.push(point(center, z));
    westBank.push(point(center - halfWidth, z));
    eastBank.push(point(center + halfWidth, z));
  }
  c.beginPath();
  westBank.concat(eastBank.slice().reverse()).forEach(([u, v], i) => {
    c[i ? "lineTo" : "moveTo"](u, v);
  });
  c.closePath();
  if (journal) {
    const wash = c.createLinearGradient(0, 0, w, h);
    wash.addColorStop(0, "#649b91af");
    wash.addColorStop(.5, "#83b7aaae");
    wash.addColorStop(1, "#3e8e8d9c");
    c.fillStyle = wash;
    c.strokeStyle = "#619d8d37";
    c.lineWidth = 6;
    c.stroke();
  } else c.fillStyle = "#467b7d";
  c.fill();
  line(westBank, "#6ead9f", 1.3);
  line(eastBank, "#6ead9f", 1.3);
  line(stream, "#a5d1c7", 0.85, [4, 7]);

  const rand = rng(43);
  for (const [x, z] of [
    [-58, -32], [-24, -12], [-26, 46], [38, 28], [52, -13],
    [56, 44], [-58, 17], [-39, -52], [13, -24], [-27,83], [45,98],
  ]) {
    for (let i = 0; i < 8; i++) {
      const [u, v] = point(x + (rand() - 0.5) * 15, z + (rand() - 0.5) * 13);
      const size = 2.2 + rand() * 4;
      c.beginPath();
      c.moveTo(u, v - size);
      c.lineTo(u - size * 0.56, v + size * 0.55);
      c.lineTo(u + size * 0.56, v + size * 0.55);
      c.closePath();
      c.fillStyle = journal ? (i % 2 ? "#82957364" : "#516d5970") : "#a1bd9a86";
      c.fill();
      if (journal) {
        c.fillStyle = "#687d604a";
        c.fillRect(u - .35, v, .7, size);
      }
    }
  }
  for (const path of paths) {
    const pts = path.map(([x, z]) => point(x, z));
    line(pts, journal ? "#a6836046" : "#222d2dde", 4.1);
    line(pts, journal ? "#9b7357bc" : "#d6a181", 1.8, [5, 4]);
  }
  const decking = lakeBoardwalk.points.map(([x,z]) => point(x,z));
  line(decking, journal ? "#866145" : "#c9a582", 2.9);
  line(decking, journal ? "#e9cd98" : "#eec99b", 1.4, [1, 3]);
  const [pavilionX,pavilionY] = point(lakePavilion.x,lakePavilion.z);
  line([[pavilionX-5,pavilionY],[pavilionX,pavilionY-5],[pavilionX+5,pavilionY],
    [pavilionX+3,pavilionY],[pavilionX+3,pavilionY+4],[pavilionX-3,pavilionY+4],
    [pavilionX-3,pavilionY],[pavilionX+5,pavilionY]], journal ? "#774f37" : "#efcbad", 1.25);

  if (options?.compact) return { point };

  if (overview) {
    const border = [];
    for (let i = 0; i <= 120; i++) {
      const angle = (i / 120) * 2 * Math.PI;
      const u = Math.cos(angle), v = Math.sin(angle);
      border.push(point((u < 0 ? -edge.west : edge.east) * Math.cbrt(u), (v < 0 ? -edge.north : edge.south) * Math.cbrt(v)));
    }
    line(border, "#a7b8ae", 1, [6, 5]);
  }

  c.fillStyle = journal ? "#78624d" : "#e6c6a8";
  c.font = "bold 11px Georgia, serif";
  c.textAlign = "center";
  c.fillText("N", w - 21, 21);
  c.beginPath();
  c.moveTo(w - 21, 27);
  c.lineTo(w - 25, 38);
  c.lineTo(w - 21, 35);
  c.lineTo(w - 17, 38);
  c.closePath();
  c.fill();
  c.textAlign = "left";

  const layers = options?.layers ?? { realms: overview };
  const features = getMapTargets(player, layers);
  if (layers.realms) {
    const routeColor = journal ? "#4a8a82" : "#89c8be";
    line(canopyRoute.map(([x,z]) => point(x,z)),routeColor,1.5,[3,3]);
    line(creekStones.map(({x,z}) => point(x,z)),routeColor,1.5,[1,3]);
  }
  const marks = [];
  for (const feature of features) {
    const [x,z] = point(feature.x,feature.z);
    const mark = [[0,0],[10,-7],[11,7],[-10,-7],[-11,7],[0,14],[0,-14],[18,0],[-18,0]]
      .map(([dx,dz]) => [x+dx,z+dz]).find(([u,v]) => !marks.some(([mu,mv]) => Math.hypot(mu-u,mv-v)<10));
    marks.push(mark ?? [x,z]);
  }
  const playerPosition = player ? point(player.x, player.z) : null;
  const nav = player?.save?.data.navTarget;
  if (nav && playerPosition) {
    const destination = navigationPoint(nav, player.scene?.residentPositions);
    const [u,v] = point(destination.x, destination.z);
    const gold = journal ? "#987025" : "#f3cd78";
    line([playerPosition,[u,v]], journal ? "#a27b36a8" : "#e8bf78a8", 1.4,[5,4]);
    line([[u,v+3],[u,v-12],[u+10,v-9],[u,v-6]],gold,2);
  }
  const reserved = [...marks, ...(playerPosition ? [playerPosition] : [])].map(([x, y]) => [x - 7, y - 7, 14, 14]);
  reserved.push([w - 36, 7, 30, 34]);
  c.font = (w < 440 ? "600 11px " : "600 12px ") + '"Microsoft YaHei", sans-serif';
  features.forEach((site, i) => {
    const [px, py] = marks[i];
    const special = site.kind !== "site";
    const known = site.known !== false;
    if (special) drawSymbol(c, site, px, py, journal);
    else {
    c.beginPath();
    c.arc(px, py, 5.6, 0, 2 * Math.PI);
    c.fillStyle = journal ? (known ? (i === 0 ? "#507876" : "#a3503e") : "#f1e3c9") :
      (known ? (i === 0 ? "#9cd6c4" : "#edbd97") : "#293a38");
    c.strokeStyle = journal ? (known ? c.fillStyle : "#89765c") : (known ? "#1f3033" : "#a1aca2");
    c.lineWidth = known ? 1.7 : 1.3;
    c.fill();
    c.stroke();
    if (journal && known) {
      c.beginPath();
      c.arc(px, py, 3.9, 0, 2 * Math.PI);
      c.strokeStyle = "#f5e6ce";
      c.lineWidth = .75;
      c.stroke();
    }
    if (site.id === "fishing" && known) {
      c.beginPath();
      c.moveTo(px + 1.7, py - 3.2);
      c.lineTo(px + 1.7, py + .6);
      c.bezierCurveTo(px + 1.7, py + 3.2, px - 2.2, py + 3.2, px - 2.2, py);
      c.strokeStyle = journal ? "#f5e6ce" : "#3b443e";
      c.lineWidth = 1.2;
      c.stroke();
    }
    }
    if (!known || (special && !["resident","realm"].includes(site.kind))) return;
    const tw = c.measureText(site.label).width + 12;
    const th = 19;
    const label = [
      [px + 9, py - 20], [px - tw - 9, py - 20], [px + 9, py + 1], [px - tw - 9, py + 1],
      [px - tw / 2, py - 28], [px - tw / 2, py + 9],
    ].find(([x, y]) =>
      x >= 3 && x + tw <= w - 3 && y >= 3 && y + th <= h - 3 &&
      !reserved.some(([rx, ry, rw, rh]) => x < rx + rw && x + tw > rx && y < ry + rh && y + th > ry),
    );
    if (!label) return;
    const [x, y] = label;
    reserved.push([x - 2, y - 2, tw + 4, th + 4]);
    c.fillStyle = journal ? "#fff7e5dc" : "#1d292cef";
    c.beginPath();
    c.roundRect(x, y, tw, th, 3);
    c.fill();
    c.fillStyle = journal ? "#613f31" : "#f2dfc7";
    c.fillText(site.label, x + 6, y + 13);
  });

  if (playerPosition) {
    c.save();
    c.translate(...playerPosition);
    // Camera forward is (-sin(yaw), -cos(yaw)) in the world X/Z plane.
    c.rotate(-player.yaw);
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(6.5, 7.5);
    c.lineTo(0, 4.5);
    c.lineTo(-6.5, 7.5);
    c.closePath();
    c.fillStyle = "#f4e7d0";
    c.strokeStyle = "#16474d";
    c.lineWidth = 1.8;
    c.lineJoin = "round";
    c.fill();
    c.stroke();
    c.restore();
  }
  return { targets: features.map((feature,index) => ({ ...feature, u: marks[index][0], v: marks[index][1],
    r: options?.touch ? 22 : 12 })), toWorld, point };
}

function drawSymbol(context, target, u, v, paper) {
  context.save();
  context.translate(u,v);
  context.fillStyle = paper ? "#fff6df" : "#2a3d3b";
  context.strokeStyle = (paper ? { realm:"#377d73", fishing:"#3f7075", forage:"#517448", resident:"#8a5942", quest:"#906815", ritual:"#775786" } : {})[target.kind] ?? "#b8d5bc";
  context.lineWidth = 1.2;
  context.lineJoin = "round";
  context.beginPath();
  if (target.kind === "fishing") {
    context.moveTo(-4,4); context.quadraticCurveTo(0,-6,4,-4); context.lineTo(4,1);
    context.quadraticCurveTo(4,5,1,3);
  } else if (target.kind === "forage") {
    context.moveTo(-4,4); context.quadraticCurveTo(-6,-4,5,-5);
    context.quadraticCurveTo(4,4,-4,4); context.lineTo(2,-2);
  } else if (target.kind === "resident") {
    context.ellipse(0,2,3,2,0,0,Math.PI*2);
    for (const [x,y] of [[-4,-1],[-2,-4],[2,-4],[4,-1]]) {
      context.moveTo(x+1,y); context.arc(x,y,1,0,Math.PI*2);
    }
  } else {
    const points = target.kind === "realm" ? 4 : 8;
    for (let index=0; index<points; index++) {
      const angle = index * Math.PI * 2 / points;
      const radius = points === 8 && index % 2 ? 2 : 5.3;
      context[index ? "lineTo" : "moveTo"](Math.sin(angle)*radius,-Math.cos(angle)*radius);
    }
    context.closePath();
  }
  context.fill(); context.stroke();
  if (target.fallback) { context.font = "bold 8px sans-serif"; context.fillStyle = context.strokeStyle; context.fillText("*",5,-3); }
  context.restore();
}
