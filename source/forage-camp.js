import * as T from "three";
import { registerAttachedLight } from "./light-pool.js";
import { bridgeDeck, canWalk, onFishingDeck, legacyPaths, riverHalfWidth, riverX, rng, tarotStand, tarotStandClearance, walkHeight } from "./terrain.js";
import { isSolsticeWindow, localDay } from "./valley-date.js";
import { resolveSeason } from "./seasons.js";
import { cardById, resolveStandCards } from "./card-deck.js";
import { cardHeight } from "./tarot-card.js";

export const materials = {
  "flat-stone": "扁溪石", petal: "落花瓣", feather: "白鹭羽",
  pinecone: "松果", driftwood: "漂流木", fluorite: "微光萤石"
};
export const recipes = {
  "skip-stone": ["精选水漂石", { "flat-stone": 3 }],
  "petal-boat": ["花瓣纸船纸", { petal: 2, driftwood: 1 }],
  "camp-chime": ["林间风铃", { feather: 2, driftwood: 2 }],
  "pinecone-feeder": ["松果喂鸟器", { pinecone: 3, driftwood: 1 }],
  "star-lantern": ["星夜河灯", { petal: 2, fluorite: 2 }],
  "wood-harp": ["原木竖琴", { driftwood: 3, feather: 2 }]
};
export const campPoints = {
  fire: [-27.5, 31.0], seat: [-30.6, 32.0], hanging: [-26.2, 26.2],
  feeder: [-26.8, 36.4], easel: [tarotStand.x, tarotStand.z], craft: [-22.2, 33.4]
};
export const warmTeapotPoint = { x: -24.5, z: 29.2 };
export const campfireLit = camp => camp.campfire === "basic-fire" || camp.campfire === "rain-shelter";
export const warmTeapotAvailable = (data, date = new Date()) => isSolsticeWindow(date) ||
  (resolveSeason(data.season, date) === "winter" && campfireLit(data.camp));

export function normalizeFeaturedCard(value, base) {
  if (!value || typeof value.id !== "string" || !value.id.trim() || value.id.length > 120 ||
      typeof value.title !== "string" || !value.title.trim() || value.title.length > 120 ||
      typeof value.image !== "string" || !value.image || value.image.length > 350000) return null;
  const { id, title, image } = value;
  if (/^data:image\/(?:webp|jpeg|png|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(image)) return { id, title, image };
  if (image.length > 2048 || image !== image.trim() || /[\\\x00-\x20\x7f]/.test(image) || /^[?#]|^\/\/|^[\w+.-]+:/.test(image)) return null;
  try {
    const url = new URL(image, base), origin = new URL(base).origin;
    return /^https?:$/.test(url.protocol) && url.origin === origin ? { id, title, image: url.href } : null;
  } catch { return null; }
}

export function craft(save, id) {
  const recipe = recipes[id];
  const inventory = save.data.inventory;
  if (!recipe || inventory.crafted.includes(id)) return false;
  const costs = Object.entries(recipe[1]);
  if (costs.some(([key, n]) => (inventory.materials[key] || 0) < n)) return false;
  for (const [key, n] of costs) inventory.materials[key] -= n;
  inventory.crafted.push(id);
  if (id === "wood-harp" && !save.data.music.unlockedInstruments.includes("harp"))
    save.data.music.unlockedInstruments.push("harp");
  save.schedule();
  return true;
}

export function foragePoints(day) {
  const random = rng(Number(day.replaceAll("-", "")));
  const pools = legacyPaths.map(path => path.slice(1).flatMap(([x, z], i) => {
    const [ax, az] = path[i];
    const length = Math.hypot(x - ax, z - az);
    return Array.from({ length: Math.floor(length / 2.6) }, (_, j) => {
      const f = (j + .5) * 2.6 / length;
      const side = random() < .5 ? -1 : 1;
      return { x: ax + (x - ax) * f + (z - az) / length * side,
        z: az + (z - az) * f - (x - ax) / length * side };
    });
  }));
  pools.push(Array.from({ length: 10 }, (_, i) => {
    const z = 14 + i * 1.15;
    return { x: riverX(z) - riverHalfWidth(z) - .8 - random() * .8, z };
  }));
  const walkable = ({x, z}) => canWalk(x, z) && bridgeDeck(x, z) === null &&
    !onFishingDeck(x, z) && !tarotStandClearance(x, z, 1.25);
  const points = [];
  const types = Object.keys(materials);
  for (const pool of pools) {
    const candidates = pool.filter(walkable);
    for (let i = 0; i < 3 && candidates.length; i++) {
      const [point] = candidates.splice(Math.floor(random() * candidates.length), 1);
      points.push(point);
    }
  }
  return points.map((point, i) => ({ ...point, id: String(i), material: types[i % types.length] }));
}

import { freezeLocalTransform, mergeRigidParts } from "./static-meshes.js";
import { addCampfire, campStump, forageModels } from "./camp-models.js";
import { rounded, turned } from "./sculpt-kit.js";

export function addForageCamp(scene, save, track, surfaces, reducedMotion, makeCard, lightPool) {
  const rock = rounded();
  const models = forageModels(track);
  const box = new T.BoxGeometry(1, 1, 1);
  const cone = new T.ConeGeometry(1, 1, 6);
  const colors = { wood:0x795439, pale:0xc69b6c, stone:0x787b78, pinecone:0xb97241 };
  const mats = Object.fromEntries(Object.entries(colors).map(([id, color]) =>
    [id, new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .06 })]));
  const glow = new T.MeshBasicMaterial({ color: 0xfff2ce, transparent: true, opacity: .65, depthWrite: false });
  function group(x = 0, z = 0) {
    const node = new T.Group();
    node.position.set(x, walkHeight(x, z), z);
    scene.add(node);
    return node;
  }
  function part(parent, geometry, mat, x, y, z, sx, sy, sz) {
    const mesh = new T.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }
  const at = key => group(...campPoints[key]);
  const fire = at("fire");
  const ringStone = rock.clone();
  const positions = ringStone.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const ripple = 1+.11*Math.sin(x*4+z*2)*Math.cos(y*4-z*3);
    positions.setXYZ(i,x*ripple,Math.tanh(y*1.18)*ripple,z*ripple);
  }
  ringStone.computeVertexNormals();
  for (let i = 0; i < 9; i++) {
    const angle = i * Math.PI * 2 / 9;
    const scale = .89 + .19 * Math.sin(i*2.34);
    const stone = part(fire, ringStone, surfaces.rockMaterial, Math.sin(angle)*.64, .076,
      Math.cos(angle)*.64, .27*scale, .17*scale, .23);
    stone.rotation.set(.1*Math.sin(i),angle,.22*Math.cos(i));
  }
  fire.name = "camp fire ring";
  const fireEffect = addCampfire(fire, track, rock, mats.pale, surfaces.barkMaterial, lightPool);
  mergeRigidParts(fire, fire.children.filter(mesh => mesh.isMesh && !mesh.material.transparent), track);
  const fireFallback = fire.children.filter(mesh => mesh.isMesh && !mesh.material.transparent);
  const shelter = new T.Group();
  shelter.name = "camp shelter";
  const postGeo = new T.CylinderGeometry(.065, .078, 2.55, 8);
  for (const x of [-.92, .92]) for (const z of [-.78, .78]) {
    part(shelter, postGeo, surfaces.barkMaterial, x, 1.18, z, 1, 1, 1);
  }
  for (const z of [-.78, .78]) part(shelter, box, surfaces.woodMaterial, 0, 2.38, z, 1.98, .1, .11);
  for (const x of [-.92, .92]) part(shelter, box, surfaces.woodMaterial, x, 2.38, 0, .11, .1, 1.68);
  part(shelter, box, surfaces.woodMaterial, 0, 2.74, 0, 2.16, .1, .1);
  for (const side of [-1, 1]) {
    const slope = part(shelter, box, surfaces.woodMaterial, 0, 2.58, side * .52, 2.24, .09, 1.12);
    slope.rotation.x = side * .32;
  }
  mergeRigidParts(shelter, shelter.children.slice(), track);
  postGeo.dispose();
  freezeLocalTransform(shelter);
  fire.add(shelter);
  const seat = at("seat");
  const setSeatModel = campStump(seat, surfaces.barkMaterial, track, .50, .46);
  const cushion = part(seat, turned([[0,-.066],[.70,-.066],[.91,-.047],[1,-.008],[.97,.051],[.83,.092],[.47,.111],[0,.116]],42),
    new T.MeshStandardMaterial({ color:0xb88b54, roughness:.97 }), 0,.504,0,.48,1,.46);
  freezeLocalTransform(cushion);
  const hanging = at("hanging");
  part(hanging, box, surfaces.barkMaterial, 0, .86, 0, .12, 1.88, .12);
  part(hanging, box, surfaces.woodMaterial, .24, 1.72, 0, .66, .1, .1);
  const brace = part(hanging, box, surfaces.woodMaterial, .16, 1.54, 0, .38, .07, .07);
  brace.rotation.z = .78;
  hanging.name = "camp chime stand";
  mergeRigidParts(hanging, hanging.children.slice(), track);
  const chimes = [0, 1, 2].map(i => part(hanging, box, mats.pale, .18 + i * .13, 1.38, 0, .085, .32 + i * .075, .085));
  const charm = part(hanging, cone, mats.pinecone, .34, 1.09, 0, .15, .22, .1);
  const feeder = at("feeder");
  part(feeder, box, surfaces.barkMaterial, 0, .28, 0, .16, .74, .16);
  part(feeder, box, surfaces.woodMaterial, 0, .63, 0, .75, .09, .52);
  const pine = part(feeder, rock, mats.pinecone, -.15, .78, 0, .14, .19, .13);
  const bird = part(feeder, rock, mats.stone, .18, .81, .03, .17, .13, .1);
  const easel = at("easel");
  easel.name = "camp tarot display";
  easel.rotation.y = tarotStand.yaw;
  const stand = new T.Group();
  easel.add(stand);
  const eased = turned([[0,-.5],[.88,-.5],[1,-.37],[1,.32],[.86,.5],[0,.5]], 24);
  const walnut = new T.MeshStandardMaterial({ color: 0x784830, map: surfaces.woodMaterial.map, roughness: .64 });
  const trim = new T.MeshStandardMaterial({ color: 0xa56b43, map: surfaces.woodMaterial.map, roughness: .53 });
  const brass = new T.MeshStandardMaterial({ color: 0xc39355, metalness: .48, roughness: .37,
    emissive: 0xb77c48, emissiveIntensity: .13 });
  const glass = new T.MeshStandardMaterial({ color: 0xfddba5, emissive: 0xffae4e, emissiveIntensity: .15, roughness: .4 });
  for (const resource of [box, eased, walnut, trim, brass, glass]) track.add(resource);
  for (const side of [-1, 1]) {
    const x = side * .72;
    part(stand, eased, walnut, x, .085, .02, .22, .16, .40);
    const leg = part(stand, box, walnut, x, .57, .02, .13, 1.05, .16);
    leg.rotation.z = side * .11;
    part(stand, eased, trim, x * .96, .26, .02, .10, .13, .105);
  }
  part(stand, box, walnut, 0, .39, .01, 1.55, .085, .12);
  part(stand, eased, walnut, 0, 1.03, -.04, 1.19, .17, .27);
  part(stand, eased, trim, 0, 1.106, -.04, 1.20, .039, .275);
  part(stand, eased, brass, 0, 1.014, .236, .068, .043, .015).rotation.x = Math.PI / 2;
  const slots = [
    [0, 1.32, -.15, 0, 1.58],
    [-.48, 1.21, -.086, .16, 1.37], [.48, 1.21, -.086, -.16, 1.37],
    [-.92, 1.11, .06, .35, 1.26], [.92, 1.11, .06, -.35, 1.26],
  ].map(([x, y, z, yaw, scale]) => {
    const rack = new T.Group();
    rack.position.set(x, y, z);
    rack.rotation.y = yaw;
    stand.add(rack);
    part(rack, box, walnut, 0, -.08, -.025, .43, .14, .26);
    part(rack, eased, trim, 0, -.016, -.025, .245, .048, .133);
    part(rack, box, brass, 0, .015, .065, .39, .023, .025);
    for (const side of [-1, 1]) part(rack, eased, brass, side * .184, .014, .065, .019, .052, .019);
    part(rack, box, walnut, 0, .137, -.073, .22, .30, .035).rotation.x = -.16;
    const card = makeCard();
    card.group.scale.setScalar(scale);
    card.group.position.set(0, cardHeight * scale * .5, -.009);
    card.group.rotation.x = -.16;
    rack.add(card.group);
    const frame = rack.children.filter(mesh => mesh.isMesh);
    mergeRigidParts(rack, frame, track);
    freezeLocalTransform(rack);
    return card;
  });
  const pin = part(stand, eased, glass, 0, 1.045, .259, .032, .036, .029);
  let pinIntensity = 0;
  registerAttachedLight(lightPool, stand, "camp-tarot", [0, 1.45, .52], 0xffbd6f, 2, () => pinIntensity);
  mergeRigidParts(stand, stand.children.filter(mesh => mesh.isMesh && mesh !== pin), track);
  freezeLocalTransform(stand);
  const picker = new T.Raycaster(), center = new T.Vector2();
  const faces = slots.flatMap(slot => slot.group.children.map(mesh => {
    mesh.userData.cardSlot = slot;
    return mesh;
  }));
  let standCards = [], layoutId, hostId, hostCard, owned, liftedId = null;
  let cardState = { id: "", title: "", source: "procedural", standCardIds: [], standCardSources: [] };
  const legacyCards = {
    "valley-dusk": { name: "溪谷暮色", edgeColor: "#d3977e" },
    "valley-breeze": { name: "林间微风", edgeColor: "#a6d1b2" },
  };
  function showStandCards() {
    slots.forEach(({ group }, i) => { group.visible = standCards[i]?.id !== liftedId; });
  }
  function syncCards() {
    if (!save) return;
    const selected = save.data.camp.easelCardId;
    if (layoutId === selected && hostId === save.featuredCardId &&
        hostCard === save.featuredCard && owned === save.ownedCardIds && standCards.length) return;
    layoutId = selected;
    hostId = save.featuredCardId;
    hostCard = save.featuredCard;
    owned = save.ownedCardIds;
    const featured = !selected || selected === hostCard?.id ? hostCard : null;
    const featuredId = selected || hostId;
    const standCatalog = resolveStandCards(owned, featuredId, featured);
    const explicit = cardById(featuredId);
    const custom = featured && (!explicit || explicit.id === featured.id);
    const legacy = Object.hasOwn(legacyCards, selected) ? legacyCards[selected] : null;
    const hero = standCatalog[0];
    const next = custom ? [{ ...cardById(featured.id), ...featured, name: featured.title }, ...standCatalog.slice(1)] :
      legacy ? [{ ...legacy, id: selected }, ...standCatalog.slice(1)] : standCatalog;
    const id = selected || (custom ? featured.id : explicit?.id) || hostId || "";
    const announceHero = custom || explicit || cardById(featured?.id);
    cardState = { id, title: custom ? featured.title : announceHero ? hero.name : "", source: "procedural",
      standCardIds: next.map(card => card.id), standCardSources: [] };
    slots.forEach((slot, i) => slot.set(next[i], source => {
      cardState.standCardSources[i] = source;
      if (i === 0 && announceHero) cardState.source = source;
    }));
    standCards = next;
    showStandCards();
  }
  const tea = group(warmTeapotPoint.x, warmTeapotPoint.z);
  const pottery = new T.MeshStandardMaterial({ color: 0xaa6348, roughness: .58 });
  const glaze = new T.MeshStandardMaterial({ color: 0xe4a46e, roughness: .44 });
  const steamGeo = new T.SphereGeometry(1, 9, 7);
  const teaBody = new T.LatheGeometry([[.05,.07],[.18,.08],[.28,.16],[.31,.27],[.29,.36],[.22,.44],[.19,.45]]
    .map(([radius, height]) => new T.Vector2(radius, height)), 32);
  const teaSpout = new T.TubeGeometry(new T.CatmullRomCurve3([
    new T.Vector3(.24,.23,0), new T.Vector3(.4,.26,0), new T.Vector3(.48,.39,0), new T.Vector3(.57,.47,0),
  ]), 15, .057, 9);
  const teaHandle = new T.TorusGeometry(.158, .031, 8, 18);
  for (const resource of [pottery, glaze, steamGeo, teaBody, teaSpout, teaHandle]) track.add(resource);
  part(tea, rock, mats.stone, 0, .026, 0, .66, .09, .46);
  part(tea, teaBody, pottery, 0, .04, 0, 1, 1, 1);
  part(tea, teaSpout, pottery, 0, .04, 0, 1, 1, 1);
  part(tea, teaHandle, pottery, -.33, .31, 0, .76, 1, 1);
  part(tea, rock, glaze, 0, .49, 0, .225, .042, .225);
  part(tea, rock, pottery, 0, .55, 0, .069, .046, .069);
  const puffs = Array.from({ length: 7 }, () => {
    const material = new T.MeshBasicMaterial({ color: 0xfff4e4, transparent: true, opacity: 0, depthWrite: false });
    track.add(material);
    return part(tea, steamGeo, material, .57, .52, 0, .04, .05, .04);
  });
  tea.rotation.y = -.42;
  const craftStand = at("craft");
  const setCraftModel = campStump(craftStand, surfaces.barkMaterial, track, .56, .56);
  freezeLocalTransform(craftStand);
  const pickups = Object.keys(materials).concat(Object.keys(materials)).map(id => {
    const parent = group();
    models.add(id, parent);
    const glint = part(parent, rock, glow, 0, .36, 0, .035, .035, .035);
    return { parent, glint };
  });
  for (const stand of [fire, seat, hanging, feeder, easel]) freezeLocalTransform(stand);
  let day, points = [];
  function syncPickups(t = 0, mood) {
    if (!save) return;
    const today = localDay(), { inventory } = save.data;
    const still = reducedMotion.matches;
    const motionTime = still ? 0 : t;
    if (today !== day) {
      day = today;
      points = foragePoints(day);
      points.forEach(({x, z}, i) => pickups[i].parent.position.set(x, walkHeight(x, z), z));
    }
    if (inventory.dailyForageDate !== day) {
      inventory.dailyForageDate = day;
      inventory.pickedIds = [];
      save.schedule();
    }
    for (let i = 0; i < pickups.length; i++) {
      pickups[i].parent.visible = !!points[i] && !inventory.pickedIds.includes(points[i].id);
      if (!pickups[i].parent.visible) continue;
      pickups[i].glint.position.y = .36 + Math.sin(motionTime * 1.7 + i) * .06;
      pickups[i].glint.scale.setScalar(.029 + .006 * Math.sin(motionTime*2.1+i));
    }
    if (mood !== undefined) {
      models.crystal.emissiveIntensity = mood === "twilight" || mood === "dusk" ? .65 : .12;
    }
  }
  return {
    get points() { return points; },
    syncPickups,
    setModels(scenes) {
      setSeatModel(scenes.camp_hearth_stump);
      setCraftModel(scenes.camp_hearth_stump);
      fireEffect.setModel(scenes.camp_campfire_ring, fireFallback);
    },
    stats: fireEffect.stats,
    teapotVisible: () => tea.visible,
    easelStats: () => ({ ...cardState, standCardSources: [...cardState.standCardSources] }),
    standCards() { syncCards(); return standCards; },
    setLiftedCard(id) {
      if (id === liftedId) return;
      liftedId = id;
      showStandCards();
    },
    pickStandCard(camera) {
      camera.updateMatrixWorld();
      easel.updateWorldMatrix(true, true);
      picker.setFromCamera(center, camera);
      const hit = picker.intersectObjects(faces, false)[0];
      return hit ? slots.indexOf(hit.object.userData.cardSlot) : 0;
    },
    update(t, dt, mood, wind) {
      if (!save) return;
      const { camp } = save.data;
      const still = reducedMotion.matches;
      const motionTime = still ? 0 : t;
      tea.visible = warmTeapotAvailable(save.data);
      if (tea.visible) for (let index = 0; index < puffs.length; index++) {
        const puff = puffs[index], age = (motionTime * .47 + index / puffs.length) % 1;
        puff.visible = !still;
        if (!puff.visible) continue;
        puff.position.set(.57 + .16 * age + .04 * Math.sin(age * 7 + index), .53 + .56 * age, .07 * Math.sin(age * 5 + index));
        puff.scale.set(.035 + age * .073, .045 + age * .045, .035 + age * .073);
        puff.material.opacity = .29 * Math.sin(Math.PI * age);
      }
      syncPickups(t, mood);
      fireEffect.update(t, dt, camp.campfire !== "unlit", wind, still);
      shelter.visible = camp.campfire === "rain-shelter";
      cushion.visible = camp.seat === "cushion";
      chimes.forEach((chime, i) => {
        chime.visible = camp.hanging !== "none";
        if (chime.visible) chime.rotation.z = .09 * Math.sin(motionTime * 1.6 + i);
      });
      charm.visible = camp.hanging === "fox-chime";
      pine.visible = bird.visible = camp.feeder === "pinecone-feeder";
      if (bird.visible) bird.rotation.z = -.18 * Math.max(0, Math.sin(motionTime * 3)) ** 4;
      syncCards();
      const dark = mood === "dusk" || mood === "twilight";
      glass.emissiveIntensity = dark ? 1.7 + .12 * Math.sin(motionTime * 2.3) : .14;
      pinIntensity = dark ? .34 : 0;
    }
  };
}
