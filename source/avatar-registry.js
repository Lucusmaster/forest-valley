import { Group, Vector3 } from "three";
import { createTravelerAvatar } from "./traveler-avatar.js";
import { createTravelerAvatarV2 } from "./traveler-avatar-v2.js";

export const FALLBACK_AVATAR_MODEL = "lantern-traveler-v1";
export const DEFAULT_AVATAR_MODEL = "lantern-traveler-v2";
const modes = new Set(["world", "first-person-lower", "hidden"]);

let cachedTravelerV2Models = null;
export function setTravelerV2Models(scenes) {
  if (scenes?.traveler_v2_cloak || scenes?.traveler_v2_hood || scenes?.traveler_v2_lantern) {
    cachedTravelerV2Models = scenes;
  }
}

function lanternTraveler(options) {
  const traveler = createTravelerAvatar({ ...options, palette: options.paletteId });
  return {
    ...traveler,
    setAppearance: ({ paletteId }) => traveler.setPalette(paletteId),
    setFirstPersonVisibility: traveler.setFirstPersonMode,
  };
}

function lanternTravelerV2(options) {
  const traveler = createTravelerAvatarV2({
    appearance: options,
    tier: options.tier,
    lit: options.lit,
    models: options.models ?? cachedTravelerV2Models ?? globalThis.__VALLEY_TRAVELER_V2_MODELS__,
  });
  return {
    ...traveler,
    setLitState: traveler.setLit,
    setFirstPersonVisibility: traveler.setVisibilityMode,
    setOpacity(value) {
      traveler.root.traverse(part => {
        if (!part.isMesh || !part.material || part.userData?.updateShadow) return;
        const materials = Array.isArray(part.material) ? part.material : [part.material];
        for (const mat of materials) {
          mat.opacity = value;
          mat.transparent = value < 0.995;
          mat.depthWrite = !mat.transparent;
        }
      });
    },
    triggerCall: () => traveler.triggerChime(),
    getHeadAnchor: (target = new Vector3()) => traveler.root.localToWorld(target.set(0, 1.78, 0)),
    getLanternAnchor: (target = new Vector3()) => traveler.root.localToWorld(target.set(0.43, 1.0, -0.39)),
  };
}

export class AvatarRegistry {
  #models = new Map([
    [FALLBACK_AVATAR_MODEL, lanternTraveler],
    [DEFAULT_AVATAR_MODEL, lanternTravelerV2],
  ]);

  registerAvatarModel(id, factory) {
    if (typeof id !== "string" || !id || typeof factory !== "function") throw new TypeError("Invalid avatar model");
    this.#models.set(id, factory);
    return () => {
      if (this.#models.get(id) !== factory) return;
      if (id === DEFAULT_AVATAR_MODEL) this.#models.set(id, lanternTravelerV2);
      else if (id === FALLBACK_AVATAR_MODEL) this.#models.set(id, lanternTraveler);
      else this.#models.delete(id);
    };
  }

  create(initial = {}) {
    const root = new Group();
    root.userData.isAvatar = true;
    let appearance = { modelId: DEFAULT_AVATAR_MODEL, ...initial };
    let model, factory, built, lit = initial.lit ?? true, mode = "world", opacity = 1, disposed = false;
    const load = () => {
      if (disposed) return;
      const nextFactory = this.#models.get(appearance.modelId) ?? this.#models.get(DEFAULT_AVATAR_MODEL);
      if (nextFactory !== factory || built?.trimStyle !== appearance.trimStyle || built?.tier !== appearance.tier) {
        const next = nextFactory({ ...appearance, lit });
        model?.root.removeFromParent();
        model?.dispose();
        model = next;
        factory = nextFactory;
        built = appearance;
        root.add(model.root);
        model.root.traverse(part => { part.castShadow = false; });
        model.setLitState(lit);
        model.setFirstPersonVisibility(mode);
        model.setOpacity?.(opacity);
      }
      model.setAppearance(appearance);
    };
    load();
    return {
      root,
      get visibilityMode() { return mode; },
      get modelRoot() { return model.root; },
      update(dt, state) { if (!disposed) model.update(dt, state); },
      setAppearance(values) { appearance = { ...appearance, ...values }; load(); },
      setTier(tier) { if (tier !== appearance.tier) { appearance = { ...appearance, tier }; load(); } },
      setLitState(value) { if (!disposed) { lit = Boolean(value); model.setLitState(lit); } },
      setFirstPersonVisibility(value) {
        if (!modes.has(value) || value === mode) return;
        mode = value;
        root.visible = mode !== "hidden";
        model.setFirstPersonVisibility(mode);
      },
      setFirstPerson(enabled) {
        this.setFirstPersonVisibility(enabled ? "first-person-lower" : "world");
      },
      setOpacity(value) { opacity = value; model.setOpacity?.(value); },
      triggerChime: () => model.triggerChime(),
      triggerWave: () => model.triggerWave(),
      triggerCall: strength => model.triggerCall(strength),
      getHeadAnchor: target => model.getHeadAnchor(target),
      getLanternAnchor: target => model.getLanternAnchor?.(target) ?? model.getHeadAnchor(target),
      dispose() { if (!disposed) { disposed = true; model.dispose(); root.clear(); root.removeFromParent(); } },
    };
  }
}

export const avatarRegistry = new AvatarRegistry();
export const registerAvatarModel = avatarRegistry.registerAvatarModel.bind(avatarRegistry);
registerAvatarModel("lantern-traveler-v2", lanternTravelerV2);
