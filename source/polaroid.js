import { seasonLabels } from "./seasons.js";

const skies = {
  morning: ["晨雾", "晨雾散去以前，脚步可以再慢一些。"],
  day: ["晴光", "让这一点晴光，留在今天的口袋里。"],
  dusk: ["暮色", "天色慢慢暗下来，溪水还亮着。"],
  twilight: ["星夜", "等第一颗星亮起，今天就轻轻合页。"],
};

export const maxCaptionLength = 60;

export function photoMetadata(landmark, season, sky, now = new Date()) {
  const [light, line] = Object.hasOwn(skies, sky) ? skies[sky] : skies.day;
  const scenery = (Object.hasOwn(seasonLabels, season) && season !== "auto" ? seasonLabels[season] + "日" : "溪谷") + light;
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
  const captions = [`在${landmark}，把${light}留在这一页。`, line, "捡起这一刻，夹在反复想念的日子里。", "溪水不催人。把脚步留在这里一会儿。"];
  return { landmark, scenery, date, takenAt: now.getTime(), captions };
}

export function composePolaroid(image, { landmark, scenery, date, caption }) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1320;
  const ctx = canvas.getContext("2d");
  const paper = ctx.createLinearGradient(0, 0, 1080, 1320);
  paper.addColorStop(0, "#fffaf0");
  paper.addColorStop(1, "#efe3cc");
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1080, 1320);
  const width = 1008, height = 900;
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const cropWidth = width / scale, cropHeight = height / scale;
  ctx.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2,
    cropWidth, cropHeight, 36, 36, width, height);
  ctx.strokeStyle = "#ad99834d";
  ctx.strokeRect(36, 36, width, height);
  ctx.fillStyle = "#433f36";
  ctx.font = '36px "KaiTi", "Noto Serif CJK SC", serif';
  const lines = Array.from(caption).reduce((rows, character) => {
    const last = rows.at(-1);
    if (ctx.measureText(last + character).width > 902) rows.push(character);
    else rows[rows.length - 1] = last + character;
    return rows;
  }, [""]);
  lines.forEach((line, index) => ctx.fillText(line, 78, 995 + index * 48));
  ctx.save();
  ctx.translate(1000, 1175);
  ctx.rotate(-.035);
  ctx.textAlign = "right";
  ctx.fillStyle = ctx.strokeStyle = "#9d4435";
  ctx.font = 'bold 30px "KaiTi", serif';
  const stamp = landmark + " · " + scenery;
  const stampWidth = ctx.measureText(stamp).width + 46;
  ctx.lineWidth = 2;
  ctx.strokeRect(-stampWidth, -32, stampWidth, 58);
  ctx.strokeRect(-stampWidth + 5, -27, stampWidth - 10, 48);
  ctx.fillText(stamp, -23, 8);
  ctx.restore();
  ctx.fillStyle = "#776854";
  ctx.font = '22px Georgia, serif';
  ctx.fillText("心屿溪谷  /  " + date, 78, 1266);
  return canvas;
}
