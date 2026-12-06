"""
source/scripts/build_secret_realm_models.py (v2 Sculpted Hero Edition)
Blender 5.4 procedural modeling & curvature-AO export pipeline for the 8 hero
Secret Realm ("沉星镜渊") GLB assets with architectural plinths, named sub-meshes,
beveled crystals, lofted organic fish, and automatic gltfpack Meshopt compression.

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


def make_mat(name, base_color=(0.15, 0.25, 0.30, 1.0), roughness=0.85, metallic=0.0,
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
    """Loft a list of vertex-coordinate rings into a smooth organic/architectural shell."""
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


def paint_curvature_vcol(obj, base_fn, cavity_darkness=0.24, ridge_boost=0.07):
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
            vert_factor[v.index] = max(1.0 - cavity_darkness, 1.0 - concavity * cavity_darkness * 2.2)
        else:
            vert_factor[v.index] = min(1.0 + ridge_boost, 1.0 - concavity * ridge_boost * 1.8)
    bm.free()

    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v_idx = mesh.loops[loop_idx].vertex_index
            co = mesh.vertices[v_idx].co
            r, g, b = base_fn(co)
            f = vert_factor.get(v_idx, 1.0)
            color_attr.data[loop_idx].color = (min(1.0, r * f), min(1.0, g * f), min(1.0, b * f), 1.0)


def create_obj_from_bm(name, bm, mat, color_fn=None):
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
        tmp_path = raw_path + ".packed.glb"
        subprocess.run([gltfpack, "-i", raw_path, "-o", tmp_path, "-cc"], check=True)
        os.replace(tmp_path, raw_path)
    print(f"[SecretRealm] Exported {raw_path}")


def build_central_tower():
    clear_scene()
    stone = make_mat("TowerStone", roughness=0.85, use_vcol=True)
    bronze = make_mat("TowerBronze", base_color=(0.60, 0.46, 0.28, 1.0), roughness=0.34, metallic=0.82, use_vcol=False)
    core_mat = make_mat("StarCore", base_color=(0.95, 0.85, 0.55, 1.0), roughness=0.14,
                        emissive=(0.98, 0.82, 0.45), emissive_strength=2.2, use_vcol=False)

    # Fluted stepped stone obelisk via loft_rings
    profile = [(5.4, 0.0), (5.0, 1.2), (4.4, 1.5), (4.1, 6.0), (4.5, 6.4), (3.8, 12.0), (4.1, 12.4), (2.9, 17.6), (3.3, 18.0)]
    bm = bmesh.new()
    rings = []
    for rad, z in profile:
        ring = []
        for i in range(16):
            a = (i / 16) * math.tau
            flute = 0.94 if i % 2 == 1 else 1.0
            ring.append((math.cos(a) * rad * flute, math.sin(a) * rad * flute, z))
        rings.append(ring)
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("TowerCore", bm, stone, lambda p: (0.08 + p.z * 0.002, 0.16 + p.z * 0.003, 0.22))

    # 3 Astrolabe Seal Rings
    for i, z_pos in enumerate([4.2, 7.6, 11.0]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=5.2 + i * 0.7, minor_radius=0.22, major_segments=36, minor_segments=12, location=(0, 0, z_pos)
        )
        ring = bpy.context.active_object
        ring.name = f"SealRing_{i}"
        ring.data.materials.append(bronze)

    # Armillary Star Core (2 crossed bronze rings + glowing center)
    for idx, rot in enumerate([(0.6, 0.2, 0), (-0.6, 0.8, 0.4)]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=1.75 + idx * 0.28, minor_radius=0.09, major_segments=28, minor_segments=8,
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
    stone = make_mat("MirrorBase", roughness=0.88, use_vcol=True)
    bronze = make_mat("MirrorRim", base_color=(0.56, 0.43, 0.27, 1.0), roughness=0.36, metallic=0.80, use_vcol=False)
    mirror_mat = make_mat("StarMirror", base_color=(0.76, 0.94, 1.0, 1.0), roughness=0.07, metallic=0.94, use_vcol=False)

    # Stepped octagonal pedestal
    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 8) * r, math.sin(i * math.tau / 8) * r, z) for i in range(8)]
        for r, z in [(1.05, 0.0), (0.95, 0.3), (0.72, 0.45), (0.64, 1.15), (0.78, 1.25)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("MirrorPedestal", bm, stone, lambda p: (0.11, 0.19, 0.25))

    # Bronze circular frame + concave dish
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.95, minor_radius=0.11, major_segments=28, minor_segments=10,
        location=(0, 0, 2.25), rotation=(math.pi / 2, 0, 0)
    )
    frame = bpy.context.active_object
    frame.name = "MirrorFrame"
    frame.data.materials.append(bronze)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.88, depth=0.14, location=(0, 0, 2.25), rotation=(math.pi / 2, 0, 0))
    plate = bpy.context.active_object
    plate.name = "MirrorPlate"
    plate.data.materials.append(mirror_mat)
    export_glb("realm_light_mirror.glb")


def build_sluice_stele():
    clear_scene()
    stone = make_mat("SteleStone", roughness=0.88, use_vcol=True)
    bm = bmesh.new()
    rings = [
        [(-w, -d, z), (w, -d, z), (w, d, z), (-w, d, z)]
        for w, d, z in [(0.68, 0.36, 0.0), (0.62, 0.32, 0.4), (0.54, 0.26, 2.7), (0.36, 0.18, 3.25)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("SluiceStele", bm, stone, lambda p: (0.10, 0.19, 0.25))

    # 3 Named liquid-glow water-tier slots (Slot_0, Slot_1, Slot_2)
    for idx, z_pos in enumerate([0.9, 1.6, 2.3]):
        slot_mat = make_mat(f"WaterSlot_{idx}", base_color=(0.22, 0.85, 0.96, 1.0), roughness=0.18,
                            emissive=(0.22, 0.85, 0.96), emissive_strength=1.4, use_vcol=False)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.26, z_pos))
        slot = bpy.context.active_object
        slot.scale = (0.38, 0.08, 0.16)
        slot.name = f"Slot_{idx}"
        slot.data.materials.append(slot_mat)
    export_glb("realm_sluice_stele.glb")


def build_resonance_bell():
    clear_scene()
    stone = make_mat("BellCage", roughness=0.86, use_vcol=True)
    crystal = make_mat("ResonanceCrystal", base_color=(0.25, 0.88, 0.98, 1.0), roughness=0.14,
                       emissive=(0.18, 0.72, 0.92), emissive_strength=1.5, use_vcol=False)

    # 3-pillar hollowed stone resonance cage
    bm_cage = bmesh.new()
    for i in range(3):
        a = i * math.tau / 3
        res = bmesh.ops.create_cone(bm_cage, cap_ends=True, segments=6, radius1=0.14, radius2=0.10, depth=2.8)
        for v in res["verts"]:
            v.co += Vector((math.cos(a) * 0.62, math.sin(a) * 0.62, 1.4))
    create_obj_from_bm("BellCage", bm_cage, stone, lambda p: (0.12, 0.20, 0.26))

    # Suspended faceted quartz core
    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 6) * r, math.sin(i * math.tau / 6) * r, z) for i in range(6)]
        for r, z in [(0.02, 0.5), (0.34, 1.1), (0.38, 1.9), (0.02, 2.5)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("ResonanceBell", bm, crystal)
    export_glb("realm_resonance_bell.glb")


def build_ancient_brazier():
    clear_scene()
    stone = make_mat("BrazierStone", roughness=0.90, use_vcol=True)
    ember = make_mat("EmberCore", base_color=(1.0, 0.62, 0.24, 1.0), roughness=0.45,
                     emissive=(1.0, 0.58, 0.18), emissive_strength=1.8, use_vcol=False)

    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 10) * r, math.sin(i * math.tau / 10) * r, z) for i in range(10)]
        for r, z in [(0.42, 0.0), (0.28, 0.45), (0.64, 0.92), (0.68, 1.08), (0.56, 1.08), (0.44, 0.82)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("AncientBrazier", bm, stone, lambda p: (0.14, 0.17, 0.20))

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.38, location=(0, 0, 0.95))
    core = bpy.context.active_object
    core.scale = (1.0, 1.0, 0.45)
    core.name = "EmberCore"
    core.data.materials.append(ember)
    export_glb("realm_ancient_brazier.glb")


def build_crystal_cluster():
    clear_scene()
    crystal = make_mat("GlowCrystal", base_color=(0.22, 0.85, 0.96, 1.0), roughness=0.12,
                       emissive=(0.18, 0.78, 0.94), emissive_strength=1.55, use_vcol=False)
    bm = bmesh.new()
    spires = [
        (0.0, 0.0, 1.55, 0.25, 0.0),
        (0.32, 0.15, 1.05, 0.18, 0.26),
        (-0.28, 0.22, 0.88, 0.16, -0.30),
        (0.14, -0.30, 0.72, 0.14, 0.22),
        (-0.18, -0.24, 0.62, 0.12, -0.18),
    ]
    for ox, oy, h, r, tilt in spires:
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=0.03, depth=h)
        for v in res["verts"]:
            vx, vy, vz = v.co.x, v.co.y, v.co.z + h * 0.5
            v.co = Vector((vx + vz * math.sin(tilt) + ox, vy + oy, vz * math.cos(tilt)))
    create_obj_from_bm("CrystalCluster", bm, crystal)
    export_glb("realm_crystal_cluster.glb")


def build_spirit_raft():
    clear_scene()
    wood = make_mat("WetRaftWood", roughness=0.64, use_vcol=True)
    bm = bmesh.new()
    for i in range(-2, 3):
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.22, radius2=0.19, depth=3.7)
        for v in res["verts"]:
            v.co = Vector((v.co.z, v.co.x + i * 0.44, v.co.y + 0.18))
    # Crossbeams
    for x_pos in [-1.1, 1.1]:
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 0.24 + x_pos, v.co.y * 2.25, v.co.z * 0.12 + 0.36))
    create_obj_from_bm("SpiritRaft", bm, wood, lambda p: (0.22, 0.16, 0.11))
    export_glb("realm_spirit_raft.glb")


def build_star_fish():
    clear_scene()
    fish = make_mat("StarFish", base_color=(0.45, 0.92, 1.0, 1.0), roughness=0.18,
                    emissive=(0.25, 0.82, 0.98), emissive_strength=1.2, use_vcol=False)
    # Organic lofted fish silhouette along X axis
    stations = [(-0.48, 0.02, 0.02), (-0.28, 0.12, 0.16), (0.0, 0.14, 0.21), (0.28, 0.08, 0.12), (0.48, 0.02, 0.19)]
    bm = bmesh.new()
    rings = []
    for x, ry, rz in stations:
        rings.append([(x, math.cos(i * math.tau / 10) * ry, math.sin(i * math.tau / 10) * rz) for i in range(10)])
    loft_rings(bm, rings, closed_caps=True)
    create_obj_from_bm("StarFish", bm, fish)
    export_glb("realm_star_fish.glb")


if __name__ == "__main__":
    build_central_tower()
    build_light_mirror()
    build_sluice_stele()
    build_resonance_bell()
    build_ancient_brazier()
    build_crystal_cluster()
    build_spirit_raft()
    build_star_fish()
