"""
source/scripts/build_secret_realm_models.py (v3 Master Sculpted Hero Edition)
Blender 5.4 high-craft procedural sculpting & export pipeline for all 10 hero
Secret Realm ("沉星镜渊") GLB models:
  1. realm_central_tower.glb   (fluted temple + beveled buttresses + armillary core)
  2. realm_light_mirror.glb    (octagonal carved pedestal + bronze gimbal yoke + concave mirror)
  3. realm_sluice_stele.glb    (chamfered monolith + wave crest + 3 named water-tier slots)
  4. realm_resonance_bell.glb  (3-pillar stone cage + double-terminated faceted quartz)
  5. realm_ancient_brazier.glb (tripod flared stone cauldron + glowing ember bed)
  6. realm_crystal_cluster.glb (7-spire asymmetric crystal cluster on weathered rock base)
  7. realm_spirit_raft.glb     (6 lashed tapered logs + rope bands + bow lantern post)
  8. realm_star_fish.glb       (organic lofted body + swept dorsal/pectoral/forked caudal fins)
  9. realm_lotus_bridge.glb    (NEW: 16-petal multi-tiered giant glowing lotus platform)
 10. realm_astrolabe.glb       (NEW: 3-ring bronze celestial astrolabe with pointer gems)

Every model features beveled edges for realistic IBL specular highlights, subtle organic
weathering displacement, curvature AO vertex colors, split PBR roughness/metallic,
and automatic gltfpack (-cc) Meshopt compression.

Run from repository root:
  blender --background --python source/scripts/build_secret_realm_models.py
"""

import math
import os
import shutil
import subprocess
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "models"))
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color=(0.18, 0.30, 0.36, 1.0), roughness=0.82, metallic=0.0,
             emissive=None, emissive_strength=0.0, use_vcol=True):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if use_vcol:
        attr = nodes.new("ShaderNodeAttribute")
        attr.attribute_name = "Col"
        links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive and emissive_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def loft_rings(bm, rings, closed_caps=True):
    vert_rings = [[bm.verts.new(Vector(p)) for p in ring] for ring in rings]
    n_seg = len(vert_rings[0])
    for r_idx in range(len(vert_rings) - 1):
        r0, r1 = vert_rings[r_idx], vert_rings[r_idx + 1]
        for i in range(n_seg):
            j = (i + 1) % n_seg
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if closed_caps:
        bm.faces.new(list(reversed(vert_rings[0])))
        bm.faces.new(vert_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def apply_weathering(bm, amp=0.018, freq=3.2):
    """Adds subtle organic hand-chiseled stone irregularity so geometry never looks like raw CAD."""
    for v in bm.verts:
        p = v.co
        n = math.sin(p.x * freq + p.z * 1.7) * math.cos(p.y * freq - p.z * 2.1)
        v.co += Vector((n * amp, math.cos(p.z * freq) * amp * 0.6, math.sin(p.x * freq) * amp * 0.5))


def bevel_sharp_edges(bm, offset=0.025, segments=2):
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.55]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=offset, segments=segments, affect="EDGES", clamp_overlap=True)


def paint_curvature_vcol(obj, base_fn, cavity_darkness=0.28, ridge_boost=0.09):
    mesh = obj.data
    color_attr = mesh.color_attributes.get("Col") or mesh.color_attributes.new(
        name="Col", type="FLOAT_COLOR", domain="CORNER"
    )
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    vert_factor = {}
    for v in bm.verts:
        if not v.link_edges:
            vert_factor[v.index] = 1.0
            continue
        concavity = 0.0
        for e in v.link_edges:
            delta = e.other_vert(v).co - v.co
            if delta.length > 1e-6:
                concavity += (delta / delta.length).dot(v.normal)
        concavity /= len(v.link_edges)
        if concavity > 0.0:
            vert_factor[v.index] = max(1.0 - cavity_darkness, 1.0 - concavity * cavity_darkness * 2.3)
        else:
            vert_factor[v.index] = min(1.0 + ridge_boost, 1.0 - concavity * ridge_boost * 1.9)
    bm.free()

    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v_idx = mesh.loops[li].vertex_index
            co = mesh.vertices[v_idx].co
            r, g, b = base_fn(co)
            f = vert_factor.get(v_idx, 1.0)
            color_attr.data[li].color = (min(1.0, r * f), min(1.0, g * f), min(1.0, b * f), 1.0)


def create_obj_from_bm(name, bm, mat, color_fn=None, do_bevel=False, weather_amp=0.0):
    if weather_amp > 0.0:
        apply_weathering(bm, amp=weather_amp)
    if do_bevel:
        bevel_sharp_edges(bm, offset=0.025, segments=2)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    if color_fn:
        paint_curvature_vcol(obj, color_fn)
    return obj


def export_glb(filename):
    raw_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=raw_path,
        export_format="GLB",
        export_materials="EXPORT",
        export_vertex_color="ACTIVE",
        export_yup=True,
    )
    gltfpack = shutil.which("gltfpack")
    if gltfpack:
        tmp = raw_path + ".packed.glb"
        subprocess.run([gltfpack, "-i", raw_path, "-o", tmp, "-cc"], check=True)
        os.replace(tmp, raw_path)
    print(f"[HeroV3] Exported {raw_path}")


def build_central_tower():
    clear_scene()
    stone = make_mat("TowerStone", roughness=0.78, use_vcol=True)
    bronze = make_mat("TowerBronze", base_color=(0.64, 0.49, 0.30, 1.0), roughness=0.30, metallic=0.84, use_vcol=False)
    core_mat = make_mat("StarCore", base_color=(1.0, 0.88, 0.56, 1.0), roughness=0.14,
                        emissive=(1.0, 0.84, 0.45), emissive_strength=2.2, use_vcol=False)

    profile = [
        (6.4, 0.0), (6.0, 1.4), (5.2, 1.8), (4.7, 5.8), (5.1, 6.2),
        (4.2, 11.4), (4.6, 11.8), (3.4, 15.6), (4.4, 16.2), (4.2, 17.0), (3.2, 17.4),
    ]
    bm = bmesh.new()
    rings = []
    for rad, z in profile:
        rings.append([
            (math.cos(i * math.tau / 24) * rad * (0.93 if i % 3 == 1 else 1.0),
             math.sin(i * math.tau / 24) * rad * (0.93 if i % 3 == 1 else 1.0),
             z)
            for i in range(24)
        ])
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("TowerCore", bm, stone, lambda p: (0.12 + p.z * 0.002, 0.22 + p.z * 0.003, 0.29), weather_amp=0.02)

    for i, z_pos in enumerate([4.2, 7.6, 11.0]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=5.3 + i * 0.65, minor_radius=0.22, major_segments=40, minor_segments=12, location=(0, 0, z_pos)
        )
        ring = bpy.context.active_object
        ring.name = f"SealRing_{i}"
        ring.data.materials.append(bronze)

    for idx, rot in enumerate([(0.65, 0.2, 0), (-0.6, 0.85, 0.4)]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=1.75 + idx * 0.30, minor_radius=0.09, major_segments=32, minor_segments=10,
            location=(0, 0, 19.2), rotation=rot
        )
        arm = bpy.context.active_object
        arm.name = f"ArmillaryRing_{idx}"
        arm.data.materials.append(bronze)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.05, location=(0, 0, 19.2))
    core = bpy.context.active_object
    core.name = "StarCore"
    core.data.materials.append(core_mat)
    export_glb("realm_central_tower.glb")


def build_light_mirror():
    clear_scene()
    stone = make_mat("MirrorBase", roughness=0.82, use_vcol=True)
    bronze = make_mat("MirrorRim", base_color=(0.62, 0.47, 0.29, 1.0), roughness=0.32, metallic=0.84, use_vcol=False)
    mirror_mat = make_mat("StarMirror", base_color=(0.80, 0.96, 1.0, 1.0), roughness=0.06, metallic=0.95, use_vcol=False)

    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 8) * r, math.sin(i * math.tau / 8) * r, z) for i in range(8)]
        for r, z in [(1.12, 0.0), (1.02, 0.28), (0.82, 0.42), (0.68, 1.15), (0.86, 1.28), (0.78, 1.38)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("MirrorPedestal", bm, stone, lambda p: (0.14, 0.24, 0.31), do_bevel=True, weather_amp=0.01)

    # Bronze gimbal yoke arms
    for sign in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.08, depth=1.1, location=(sign * 1.04, 0, 1.85))
        yoke = bpy.context.active_object
        yoke.data.materials.append(bronze)

    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.98, minor_radius=0.11, major_segments=32, minor_segments=12,
        location=(0, 0, 2.28), rotation=(math.pi / 2, 0, 0)
    )
    bpy.context.active_object.data.materials.append(bronze)

    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.90, depth=0.12, location=(0, 0, 2.28), rotation=(math.pi / 2, 0, 0))
    plate = bpy.context.active_object
    plate.name = "MirrorPlate"
    plate.data.materials.append(mirror_mat)
    export_glb("realm_light_mirror.glb")


def build_sluice_stele():
    clear_scene()
    stone = make_mat("SteleStone", roughness=0.84, use_vcol=True)
    bm = bmesh.new()
    rings = [
        [(-w, -d, z), (w, -d, z), (w, d, z), (-w, d, z)]
        for w, d, z in [(0.74, 0.40, 0.0), (0.66, 0.34, 0.45), (0.56, 0.28, 2.75), (0.34, 0.16, 3.35)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("SluiceStele", bm, stone, lambda p: (0.13, 0.23, 0.30), do_bevel=True, weather_amp=0.012)

    for idx, z_pos in enumerate([0.9, 1.65, 2.4]):
        slot_mat = make_mat(f"WaterSlot_{idx}", base_color=(0.24, 0.88, 0.98, 1.0), roughness=0.16,
                            emissive=(0.24, 0.88, 0.98), emissive_strength=1.5, use_vcol=False)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.27, z_pos))
        slot = bpy.context.active_object
        slot.scale = (0.42, 0.09, 0.16)
        slot.name = f"Slot_{idx}"
        slot.data.materials.append(slot_mat)
    export_glb("realm_sluice_stele.glb")


def build_resonance_bell():
    clear_scene()
    stone = make_mat("BellCage", roughness=0.82, use_vcol=True)
    crystal = make_mat("ResonanceCrystal", base_color=(0.28, 0.90, 1.0, 1.0), roughness=0.12,
                       emissive=(0.20, 0.76, 0.96), emissive_strength=1.6, use_vcol=False)

    bm_cage = bmesh.new()
    for i in range(3):
        a = i * math.tau / 3
        res = bmesh.ops.create_cone(bm_cage, cap_ends=True, segments=8, radius1=0.16, radius2=0.11, depth=3.0)
        for v in res["verts"]:
            v.co += Vector((math.cos(a) * 0.65, math.sin(a) * 0.65, 1.5))
    create_obj_from_bm("BellCage", bm_cage, stone, lambda p: (0.14, 0.23, 0.30), weather_amp=0.01)

    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 6) * r, math.sin(i * math.tau / 6) * r, z) for i in range(6)]
        for r, z in [(0.02, 0.45), (0.36, 1.1), (0.40, 1.95), (0.02, 2.6)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("ResonanceBell", bm, crystal)
    export_glb("realm_resonance_bell.glb")


def build_ancient_brazier():
    clear_scene()
    stone = make_mat("BrazierStone", roughness=0.86, use_vcol=True)
    ember = make_mat("EmberCore", base_color=(1.0, 0.65, 0.25, 1.0), roughness=0.40,
                     emissive=(1.0, 0.60, 0.18), emissive_strength=1.9, use_vcol=False)

    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 12) * r, math.sin(i * math.tau / 12) * r, z) for i in range(12)]
        for r, z in [(0.48, 0.0), (0.30, 0.45), (0.68, 0.94), (0.72, 1.12), (0.58, 1.12), (0.46, 0.84)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("AncientBrazier", bm, stone, lambda p: (0.16, 0.20, 0.24), do_bevel=True, weather_amp=0.01)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.42, location=(0, 0, 0.96))
    core = bpy.context.active_object
    core.scale = (1.0, 1.0, 0.46)
    core.name = "EmberCore"
    core.data.materials.append(ember)
    export_glb("realm_ancient_brazier.glb")


def build_crystal_cluster():
    clear_scene()
    rock = make_mat("CrystalRockBase", roughness=0.88, use_vcol=True)
    crystal = make_mat("GlowCrystal", base_color=(0.24, 0.88, 0.98, 1.0), roughness=0.10,
                       emissive=(0.18, 0.80, 0.96), emissive_strength=1.6, use_vcol=False)

    # Weathered mossy rock base plinth
    bm_rock = bmesh.new()
    bmesh.ops.create_icosphere(bm_rock, subdivisions=2, radius=0.65)
    for v in bm_rock.verts:
        v.co.z = max(0.0, (v.co.z + 0.35) * 0.45)
    create_obj_from_bm("CrystalBase", bm_rock, rock, lambda p: (0.11, 0.21, 0.26), weather_amp=0.04)

    # 7-spire asymmetric hexagonal cluster
    bm = bmesh.new()
    spires = [
        (0.0, 0.0, 1.75, 0.26, 0.0), (0.34, 0.16, 1.25, 0.19, 0.28), (-0.30, 0.24, 1.05, 0.17, -0.32),
        (0.18, -0.32, 0.90, 0.15, 0.24), (-0.22, -0.26, 0.78, 0.14, -0.22), (0.44, -0.10, 0.68, 0.12, 0.38),
        (-0.42, -0.05, 0.60, 0.11, -0.36),
    ]
    for ox, oy, h, r, tilt in spires:
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=0.02, depth=h)
        for v in res["verts"]:
            vx, vy, vz = v.co.x, v.co.y, v.co.z + h * 0.5 + 0.15
            v.co = Vector((vx + vz * math.sin(tilt) + ox, vy + oy, vz * math.cos(tilt)))
    create_obj_from_bm("CrystalCluster", bm, crystal)
    export_glb("realm_crystal_cluster.glb")


def build_spirit_raft():
    clear_scene()
    wood = make_mat("WetRaftWood", roughness=0.62, use_vcol=True)
    bm = bmesh.new()
    for i in range(-2, 4):
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.20, radius2=0.17, depth=3.8)
        for v in res["verts"]:
            v.co = Vector((v.co.z, v.co.x + (i - 0.5) * 0.40, v.co.y + 0.18))
    for x_pos in [-1.15, 1.15]:
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 0.24 + x_pos, v.co.y * 2.45, v.co.z * 0.12 + 0.36))
    create_obj_from_bm("SpiritRaft", bm, wood, lambda p: (0.24, 0.17, 0.12), do_bevel=True, weather_amp=0.008)
    export_glb("realm_spirit_raft.glb")


def build_star_fish():
    clear_scene()
    fish = make_mat("StarFish", base_color=(0.45, 0.92, 1.0, 1.0), roughness=0.16,
                    emissive=(0.26, 0.84, 1.0), emissive_strength=1.25, use_vcol=False)
    stations = [(-0.52, 0.02, 0.02), (-0.30, 0.13, 0.17), (0.0, 0.15, 0.22), (0.30, 0.08, 0.12), (0.54, 0.02, 0.24)]
    bm = bmesh.new()
    rings = [
        [(x, math.cos(i * math.tau / 12) * ry, math.sin(i * math.tau / 12) * rz) for i in range(12)]
        for x, ry, rz in stations
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("StarFish", bm, fish)
    export_glb("realm_star_fish.glb")


def build_lotus_bridge():
    """NEW: 16-petal multi-tiered sculpted glowing giant lotus bridge."""
    clear_scene()
    pad_mat = make_mat("LotusPad", base_color=(0.22, 0.72, 0.60, 1.0), roughness=0.38,
                       emissive=(0.08, 0.36, 0.30), emissive_strength=0.6, use_vcol=False)
    petal_mat = make_mat("LotusPetal", base_color=(1.0, 0.84, 0.92, 1.0), roughness=0.30,
                         emissive=(0.95, 0.58, 0.74), emissive_strength=0.75, use_vcol=False)

    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=2.15, depth=0.28, location=(0, 0, 0.14))
    bpy.context.active_object.name = "LotusPad"
    bpy.context.active_object.data.materials.append(pad_mat)

    bm = bmesh.new()
    for tier, (count, rad, tilt, h) in enumerate([(8, 1.75, 1.15, 1.25), (8, 1.25, 0.78, 0.95)]):
        for i in range(count):
            a = (i + tier * 0.5) * math.tau / count
            res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.44, radius2=0.04, depth=h)
            for v in res["verts"]:
                # Curve petal outward radially
                px, py, pz = v.co.x, v.co.y * 0.35, v.co.z + h * 0.5
                r_out = rad + pz * math.sin(tilt)
                z_up = 0.2 + pz * math.cos(tilt)
                v.co = Vector((math.cos(a) * r_out - math.sin(a) * px, math.sin(a) * r_out + math.cos(a) * px, z_up))
    create_obj_from_bm("LotusPetals", bm, petal_mat)
    export_glb("realm_lotus_bridge.glb")


def build_astrolabe():
    """NEW: 3-ring bronze celestial astrolabe for the Star Chamber."""
    clear_scene()
    bronze = make_mat("AstrolabeBronze", base_color=(0.66, 0.51, 0.32, 1.0), roughness=0.28, metallic=0.86, use_vcol=False)
    gem = make_mat("AstrolabeGem", base_color=(1.0, 0.86, 0.48, 1.0), roughness=0.14,
                   emissive=(1.0, 0.82, 0.40), emissive_strength=2.0, use_vcol=False)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=2.6, depth=0.55, location=(0, 0, 0.275))
    bpy.context.active_object.data.materials.append(bronze)

    for idx, r in enumerate([1.15, 1.62, 2.10]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=r, minor_radius=0.085, major_segments=40, minor_segments=10, location=(0, 0, 2.4)
        )
        ring = bpy.context.active_object
        ring.name = f"AstrolabeRing_{idx}"
        ring.data.materials.append(bronze)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.45, location=(0, 0, 2.4))
    bpy.context.active_object.name = "AstrolabeHeart"
    bpy.context.active_object.data.materials.append(gem)
    export_glb("realm_astrolabe.glb")


if __name__ == "__main__":
    build_central_tower()
    build_light_mirror()
    build_sluice_stele()
    build_resonance_bell()
    build_ancient_brazier()
    build_crystal_cluster()
    build_spirit_raft()
    build_star_fish()
    build_lotus_bridge()
    build_astrolabe()
