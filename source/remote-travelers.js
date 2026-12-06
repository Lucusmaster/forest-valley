import * as T from "three";
import { avatarRegistry } from "./avatar-registry.js";

export const REMOTE_LIMIT = 12;
export const INTERPOLATION_DELAY = 120;
export const travelerLod = distance => distance < 18 ? "standard" : distance < 42 ? "performance" : distance <= 75 ? "sprite" : "hidden";
const clamp01 = value => Math.min(1, Math.max(0, value));
const mix = (from, to, weight) => from + (to - from) * weight;

export function interpolateTraveler(samples, time, walkHeight) {
  let index = samples.findIndex(sample => sample.at >= time);
  if (index < 0) index = samples.length - 1;
  const from = samples[Math.max(0, index - 1)], to = samples[index];
  const weight = from === to ? 1 : clamp01((time - from.at) / (to.at - from.at));
  const state = weight < .5 ? from : to;
  const x = mix(from.x, to.x, weight), z = mix(from.z, to.z, weight);
  const yawDelta = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  const y = mix(from.y, to.y, weight), floor = state.realmId === "waterfall_secret" ? y : walkHeight(x, z);
  return { ...state, x, z, y: state.grounded ? floor + (state.pose === "sit" ? Math.min(.65, Math.max(0, y - floor)) : 0) : Math.max(y, floor), yaw: from.yaw + yawDelta * weight };
}

export class RemoteTravelerManager {
  constructor({ scene, walkHeight, mirror, lightPool, registry = avatarRegistry }) {
    Object.assign(this, { scene, walkHeight, mirror, lightPool, registry });
    this.peers = new Map();
    this.lightGeo = new T.RingGeometry(.08, .12, 24).rotateX(-Math.PI / 2);
    const size = 24, pixels = new Uint8Array(size * size * 4);
    for (let index = 0; index < size * size; index++) {
      const radius = Math.hypot(index % size - 11.5, Math.floor(index / size) - 11.5) / 11.5;
      pixels.set([255, 217, 159, Math.round(255 * Math.max(0, 1 - radius) ** 2)], index * 4);
    }
    this.glow = new T.DataTexture(pixels, size, size);
    this.glow.needsUpdate = true;
  }
  receive(state, now) {
    const id = state.peerId;
    let peer = this.peers.get(id);
    if (!peer) {
      peer = { samples: [], opacity: 0, position: new T.Vector3(), lantern: new T.Vector3(), head: new T.Vector3() };
      this.peers.set(id, peer);
    }
    peer.left = false;
    const last = peer.samples.at(-1);
    if (last && state.ts <= last.ts) return;
    if (last && last.realmId !== state.realmId) {
      peer.samples.length = 0;
      peer.warp = null;
      peer.opacity = 0;
    } else if (last && Math.hypot(state.x - last.x, state.y - last.y, state.z - last.z) > 8) {
      if (peer.lod !== "hidden" && peer.opacity > .05 && peer.frame) peer.warp = { from: peer.frame, until: now + 90 };
      else peer.opacity = 0;
      peer.samples.length = 0;
    }
    const at = last && peer.samples.length ? Math.max(last.at + 1, Math.min(last.at + state.ts - last.ts, now + 60)) : now;
    peer.state = state;
    peer.samples.push({ ...state, at });
    if (peer.samples.length > 24) peer.samples.shift();
  }
  remove(id) {
    const peer = this.peers.get(id);
    if (peer) { peer.left = true; peer.clearLight?.(); peer.clearLight = null; }
  }
  setLit(id, lit) { const peer = this.peers.get(id); if (peer) { peer.lit = lit; peer.avatar?.setLitState(lit); } }
  act(id, kind, strength, now) {
    const peer = this.peers.get(id);
    if (!peer || peer.left) return;
    if (kind === "call") {
      peer.call = { now, strength };
      peer.avatar?.triggerCall(strength);
    } else if (kind === "wave") peer.avatar?.triggerWave();
    else peer.avatar?.triggerChime();
  }
  clearAvatar(peer) {
    this.mirror?.removeSkipMeshes?.(peer.meshes);
    peer.avatar?.dispose();
    peer.avatar = null;
    peer.meshes = null;
    peer.appearance = null;
  }
  clearSprite(peer) {
    if (peer.sprite) { peer.sprite.removeFromParent(); peer.sprite.material.dispose(); peer.sprite = null; }
  }
  trackMeshes(peer) {
    this.mirror?.removeSkipMeshes?.(peer.meshes);
    const meshes = [];
    peer.avatar.modelRoot.traverse(part => { if (part.isMesh) meshes.push(part); });
    peer.meshes = meshes;
    this.mirror?.addSkipMeshes(meshes);
  }
  update(now, dt, camera, { dark = false, reducedMotion = false, realmId = "valley" } = {}) {
    const ranked = [];
    for (const [id, peer] of this.peers) {
      if (peer.warp && (reducedMotion || now >= peer.warp.until)) { peer.warp = null; peer.opacity = 0; }
      const state = peer.warp?.from ?? interpolateTraveler(peer.samples, now - INTERPOLATION_DELAY, this.walkHeight);
      peer.frame = state;
      peer.position.set(state.x, state.y, state.z);
      peer.head.set(state.x, state.y + (state.pose === "sit" ? 1.08 : 1.78), state.z);
      peer.lantern.set(state.x, state.y + (state.pose === "sit" ? .60 : 1.1), state.z);
      peer.distance = peer.lantern.distanceTo(camera);
      const dy = camera.y - Math.max(state.y + .1, Math.min(camera.y, peer.head.y));
      peer.nearDistance = Math.hypot(state.x - camera.x, dy, state.z - camera.z);
      if (!peer.left && (peer.state.realmId ?? "valley") === realmId && peer.distance <= 75) ranked.push(peer);
      if (peer.left && peer.opacity < .015) this.destroy(id, peer);
    }
    ranked.sort((first, second) => first.distance - second.distance);
    const rendered = new Set(ranked.slice(0, REMOTE_LIMIT));
    const fading = [...this.peers.values()].filter(peer => peer.left && peer.lod && peer.lod !== "hidden");
    const departing = new Set(fading.slice(0, REMOTE_LIMIT - rendered.size));
    const lights = new Set(dark ? ranked.filter(peer => peer.nearDistance >= .85 && peer.distance < 18).slice(0, 2) : []);
    const blend = reducedMotion ? 1 : 1 - Math.exp(-Math.max(0, dt) * 13);
    for (const [id, peer] of this.peers) {
      const { frame, distance, nearDistance } = peer;
      const lod = rendered.has(peer) ? travelerLod(distance) : departing.has(peer) ? peer.lod : "hidden";
      peer.lod = lod;
      const target = !peer.left && !peer.warp && lod !== "hidden" ? clamp01((nearDistance - .50) / .35) : 0;
      peer.opacity = nearDistance <= .5 ? 0 : mix(peer.opacity, target, blend);
      if (nearDistance < .85) peer.opacity = Math.min(peer.opacity, target);
      if (lod === "standard" || lod === "performance") {
        this.clearSprite(peer);
        const appearance = peer.state.appearance;
        const key = `${appearance.modelId}|${appearance.paletteId}|${appearance.trimStyle}|${lod}`;
        if (!peer.avatar) {
          peer.avatar = this.registry.create({ ...appearance, playerId: id, tier: lod, lit: Boolean(peer.lit) });
          peer.avatar.root.userData.socialOwned = peer.avatar.root.userData.realmTraveler = true;
          this.scene.add(peer.avatar.root);
          this.trackMeshes(peer);
        } else if (peer.appearance !== key) {
          const model = peer.avatar.modelRoot;
          peer.avatar.setAppearance({ ...appearance, tier: lod });
          if (model !== peer.avatar.modelRoot) this.trackMeshes(peer);
        }
        peer.appearance = key;
        const avatar = peer.avatar;
        avatar.root.position.copy(peer.position);
        avatar.root.rotation.y = frame.yaw;
        avatar.root.visible = peer.opacity > .015;
        avatar.setOpacity(peer.opacity);
        avatar.update(dt, { ...frame, reducedMotion, lampScale: dark ? 1 : .35 });
        avatar.getHeadAnchor(peer.head);
        avatar.getLanternAnchor(peer.lantern);
      } else {
        this.clearAvatar(peer);
        if (lod === "sprite") {
          if (!peer.sprite) {
            peer.sprite = new T.Sprite(new T.SpriteMaterial({ map: this.glow, transparent: true, depthWrite: false }));
            peer.sprite.userData.socialOwned = peer.sprite.userData.realmTraveler = true;
            peer.sprite.scale.setScalar(1.35);
            this.scene.add(peer.sprite);
          }
          peer.sprite.position.copy(peer.lantern);
          peer.sprite.material.opacity = peer.opacity;
        } else this.clearSprite(peer);
      }
      if (lights.has(peer) && !peer.clearLight) peer.clearLight = this.lightPool?.register({
        id: `remote:${id}`, color: 0xffc27a, distance: 4, priority: -1,
        getPos: () => peer.lantern, getIntensity: () => .36 * peer.opacity,
      });
      else if (!lights.has(peer) && peer.clearLight) { peer.clearLight(); peer.clearLight = null; }
      const age = peer.call && (now - peer.call.now) / 1500;
      if (peer.call && age < 1 && rendered.has(peer) && target > 0) {
        if (!peer.ring) {
          peer.ring = new T.Mesh(this.lightGeo, new T.MeshBasicMaterial({ color: 0xffd49a, transparent: true, depthWrite: false, side: T.DoubleSide }));
          peer.ring.userData.socialOwned = true;
          this.scene.add(peer.ring);
        }
        peer.ring.visible = true;
        peer.ring.position.copy(peer.lantern);
        peer.ring.scale.setScalar(reducedMotion ? 6 * peer.call.strength : 1 + age * 24 * peer.call.strength);
        peer.ring.material.opacity = (1 - age) * .7 * peer.opacity;
      } else if (peer.ring) peer.ring.visible = false;
    }
  }
  destroy(id, peer) {
    this.clearAvatar(peer);
    this.clearSprite(peer);
    peer.ring?.removeFromParent();
    peer.ring?.material.dispose();
    peer.clearLight?.();
    this.peers.delete(id);
  }
  dispose() { for (const [id, peer] of this.peers) this.destroy(id, peer); this.lightGeo.dispose(); this.glow.dispose(); }
}
