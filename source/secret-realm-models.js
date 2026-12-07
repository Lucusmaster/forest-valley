import realm_central_tower from "./models/realm_central_tower.glb";
import realm_light_mirror from "./models/realm_light_mirror.glb";
import realm_sluice_stele from "./models/realm_sluice_stele.glb";
import realm_resonance_bell from "./models/realm_resonance_bell.glb";
import realm_ancient_brazier from "./models/realm_ancient_brazier.glb";
import realm_crystal_cluster from "./models/realm_crystal_cluster.glb";
import realm_spirit_raft from "./models/realm_spirit_raft.glb";
import realm_star_fish from "./models/realm_star_fish.glb";

import realm_lotus_bridge from "./models/realm_lotus_bridge.glb";
import realm_astrolabe from "./models/realm_astrolabe.glb";

import sr_carved_pillar from "./models/secret-realm/sr_carved_pillar.glb";
import sr_echo_bell_arch from "./models/secret-realm/sr_echo_bell_arch.glb";
import sr_tide_sluice_monolith from "./models/secret-realm/sr_tide_sluice_monolith.glb";
import sr_lotus_mirror_raft from "./models/secret-realm/sr_lotus_mirror_raft.glb";
import sr_quartz_crystal_cluster from "./models/secret-realm/sr_quartz_crystal_cluster.glb";
import sr_floating_ruin_platform from "./models/secret-realm/sr_floating_ruin_platform.glb";
import sr_cavern_rib_arch from "./models/secret-realm/sr_cavern_rib_arch.glb";
import sr_alcove_sanctuary from "./models/secret-realm/sr_alcove_sanctuary.glb";

const resolveAsset = (url) => new URL(url, import.meta.url).href;

export const ASSET_URLS = Object.fromEntries(
  Object.entries({
    realm_lotus_bridge,
    realm_astrolabe,
    realm_central_tower,
    realm_light_mirror,
    realm_sluice_stele,
    realm_resonance_bell,
    realm_ancient_brazier,
    realm_crystal_cluster,
    realm_spirit_raft,
    realm_star_fish,
    sr_carved_pillar,
    sr_echo_bell_arch,
    sr_tide_sluice_monolith,
    sr_lotus_mirror_raft,
    sr_quartz_crystal_cluster,
    sr_floating_ruin_platform,
    sr_cavern_rib_arch,
    sr_alcove_sanctuary,
  }).map(([k, v]) => [k, resolveAsset(v)])
);
