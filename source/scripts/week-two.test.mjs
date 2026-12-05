import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { albumLimit, isPhotoThumbnail, ValleySave } from "../save.js";
import { maxCaptionLength, photoMetadata } from "../polaroid.js";
import { talk } from "../residents.js";

const key = "xinyu.valley.save.v1.";
const thumbnail = "data:image/webp;base64,UklGRg==";
const print = takenAt => ({ thumbnail, takenAt, landmark: "镜水湾", scenery: "冬日暮色", date: "2026-12-01", caption: "溪水不催人。" });

function storage(context, entries = {}, canFit = () => true) {
  const records = new Map(Object.entries(entries));
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: name => records.get(name) ?? null,
    setItem(name, value) {
      if (!canFit(JSON.parse(value))) throw new DOMException("Disk full", "QuotaExceededError");
      records.set(name, value);
    },
    removeItem: name => records.delete(name),
  } });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  return records;
}

test("loads pre-album v1 data without changing progress or account boundaries", context => {
  storage(context, { [key + "guest"]: JSON.stringify({ version: 1, accountId: "guest", codex: { dew: { stage: 2 } } }) });
  const save = new ValleySave();
  assert.equal(save.data.version, 1);
  assert.deepEqual(save.data.album, []);
  assert.equal(save.data.codex.dew.stage, 2);
  assert.equal(save.clipPhoto(print(100)), true);
  save.setAccount("other");
  assert.deepEqual(save.data.album, []);
  save.setAccount("guest");
  assert.deepEqual(save.data.album.map(entry => entry.takenAt), [100]);
});

test("v1 albums accept only bounded raster thumbnails and keep the latest twelve", context => {
  const stored = [...Array.from({ length: 15 }, (_, index) => print(index + 1)), null,
    { ...print(29), thumbnail: "https://example.invalid/thumb" },
    { ...print(30), thumbnail: "data:image/svg+xml;base64,AA==" },
    { ...print(31), thumbnail: "data:image/webp;base64,INVALID!" },
    { ...print(32), thumbnail: "data:image/png;base64," + "A".repeat(180001) },
    { ...print("33") }, { ...print(16), date: "yesterday", caption: "字".repeat(100), unknown: true }];
  storage(context, { [key + "guest"]: JSON.stringify({ version: 1, accountId: "guest", album: stored }) });
  const save = new ValleySave();
  assert.equal(save.data.album.length, albumLimit);
  assert.deepEqual(save.data.album.map(entry => entry.takenAt), [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5]);
  assert.equal(save.data.album[0].caption.length, maxCaptionLength);
  assert.equal(save.data.album[0].date, "");
  assert.equal(save.data.album[0].unknown, undefined);
  assert.equal(isPhotoThumbnail(thumbnail), true);
  assert.equal(save.clipPhoto(print(17)), true);
  assert.deepEqual([save.data.album.length, save.data.album[0].takenAt, save.data.album.at(-1).takenAt], [12, 17, 6]);
});

test("quota fallback evicts the oldest album entries before codex images and never throws", context => {
  let capacity = 2;
  const records = storage(context, {}, data => data.album.length <= capacity);
  const save = new ValleySave();
  save.data.codex.dew = { stage: 3, photoThumb: thumbnail };
  for (const time of [20, 10, 30]) assert.equal(save.clipPhoto(print(time)), true);
  const persisted = () => JSON.parse(records.get(key + "guest"));
  assert.deepEqual(persisted().album.map(entry => entry.takenAt), [30, 20]);
  assert.equal(persisted().codex.dew.photoThumb, thumbnail);
  capacity = 0;
  assert.equal(save.clipPhoto(print(40)), false);
  assert.deepEqual(persisted().album, []);
  assert.equal(persisted().codex.dew.stage, 3);
  capacity = -1;
  assert.equal(save.clipPhoto(print(50)), false);
  assert.deepEqual(persisted().album, []);
});

test("photo seal and four distinct captions are derived from the current valley scene", () => {
  const now = new Date(2026, 11, 1, 19, 30);
  const metadata = photoMetadata("镜水湾", "winter", "dusk", now);
  assert.deepEqual([metadata.landmark, metadata.scenery, metadata.date, metadata.takenAt], ["镜水湾", "冬日暮色", "2026-12-01", now.getTime()]);
  assert.match(metadata.captions[0], /镜水湾.*暮色/);
  assert.equal(new Set(metadata.captions).size, 4);
  assert.ok(metadata.captions.every(line => line.length <= maxCaptionLength));
  assert.equal(photoMetadata("松影林", "spring", "morning", now).scenery, "春日晨雾");
  assert.equal(photoMetadata("小径", "auto", "unknown", now).scenery, "溪谷晴光");
});

test("resident notes carry new and complete quest marks without changing affinity rules", context => {
  storage(context);
  const save = new ValleySave(), notes = [];
  const game = { save, greetResident(...args) { notes.push(args); }, showDiscovery() { assert.fail("greetings should use the letter"); } };
  talk(game, "turtle");
  assert.equal(notes[0][0].name, "阿砚");
  assert.equal(notes[0][1], 1);
  assert.match(notes[0][3], /^新委托/);
  talk(game, "fox");
  assert.match(notes[1][3], /^已完成/);
  assert.equal(save.data.quests["fox-1"].status, "done");
  assert.equal(notes[1][1], 2);
  save.flush();
});

test("all first-party browser source stays free of native select elements", async () => {
  const source = resolve(import.meta.dirname, "..");
  for (const file of await readdir(source)) {
    if (!/\.(?:html|js)$/.test(file)) continue;
    const code = await readFile(resolve(source, file), "utf8");
    assert.doesNotMatch(code, /<\s*select\b|createElement\(\s*["'`]select["'`]/i, file);
  }
});
