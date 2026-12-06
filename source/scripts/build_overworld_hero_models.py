"""
source/scripts/build_overworld_hero_models.py
Blender 5.4 sculpted hero modeling pipeline for Main Overworld close-up landmarks & residents:
  1. resident_turtle.glb      (sculpted domed carapace with raised scutes, soft limbs, cozy scarf, glossy eyes)
  2. resident_fox.glb         (organic lofted snout/torso, pointed inner-lined ears, fluffy curved tail)
  3. camp_hearth_stump.glb    (flared root buttresses, furrowed bark, beveled top ring & radial grain cracks)
  4. camp_campfire_ring.glb   (12 weathered river stones + 6 notched split logs + glowing ember mound)
  5. garden_stone_lantern.glb (traditional carved pagoda stone lantern with beveled eaves & glowing core)
  6. garden_bridge_post.glb   (carved lotus-bud wooden/stone bridge finial post with bronze collar)

Run from repository root:
  blender --background --python source/scripts/build_overworld_hero_models.py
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


def make_mat(name, base_color=(0.3, 0.3, 0.3, 1.0), roughness=0.82, metallic=0.0,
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


def paint_curvature_vcol(obj, base_fn, cavity_darkness=0.26, ridge_boost=0.08):
    mesh = obj.data
    attr = mesh.color_attributes.get("Col") or mesh.color_attributes.new(
        name="Col", type="FLOAT_COLOR", domain="CORNER"
    )
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    factors = {}
    for v in bm.verts:
        concavity = 0.0
        for e in v.link_edges:
            d = e.other_vert(v).co - v.co
            if d.length > 1e-6:
                concavity += (d / d.length).dot(v.normal)
        concavity /= max(1, len(v.link_edges))
        factors[v.index] = (
            max(1.0 - cavity_darkness, 1.0 - concavity * cavity_darkness * 2.3)
            if concavity > 0
            else min(1.0 + ridge_boost, 1.0 - concavity * ridge_boost * 1.8)
        )
    bm.free()
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v_idx = mesh.loops[li].vertex_index
            r, g, b = base_fn(mesh.vertices[v_idx].co)
            f = factors.get(v_idx, 1.0)
            attr.data[li].color = (min(1.0, r * f), min(1.0, g * f), min(1.0, b * f), 1.0)


def create_mesh_obj(name, bm, mat, color_fn=None, bevel_offset=0.0):
    if bevel_offset > 0.0:
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > 0.55]
        if edges:
            bmesh.ops.bevel(bm, geom=edges, offset=bevel_offset, segments=2, affect="EDGES", clamp_overlap=True)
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
    print(f"[OverworldHero] Exported {raw_path}")


def build_resident_turtle():
    clear_scene()
    shell_mat = make_mat("TurtleShell", roughness=0.72, use_vcol=True)
    skin_mat = make_mat("TurtleSkin", roughness=0.78, use_vcol=True)
    scarf_mat = make_mat("TurtleScarf", base_color=(0.78, 0.34, 0.24, 1.0), roughness=0.86, use_vcol=False)
    eye_mat = make_mat("TurtleEye", base_color=(0.03, 0.025, 0.03, 1.0), roughness=0.10, use_vcol=False)
    catchlight_mat = make_mat(
        "EyeCatchlight",
        base_color=(1.0, 0.96, 0.86, 1.0),
        roughness=0.18,
        emissive=(1.0, 0.94, 0.82),
        emissive_strength=0.55,
        use_vcol=False,
    )

    # Domed carapace with subtle sculpted hexagonal scute ridges
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.46)
    for v in bm.verts:
        if v.co.z < 0:
            v.co.z *= 0.28
        else:
            scute = abs(math.sin(math.atan2(v.co.y, v.co.x) * 3.5)) * 0.025
            v.co.z = v.co.z * 0.72 + scute
        v.co.x *= 1.12
        v.co.z += 0.24
    create_mesh_obj("TurtleShell", bm, shell_mat, lambda p: (0.28, 0.38, 0.26) if p.z > 0.24 else (0.62, 0.56, 0.42))

    # Head + neck + 4 cozy rounded legs
    bm_body = bmesh.new()
    res_h = bmesh.ops.create_uvsphere(bm_body, u_segments=16, v_segments=12, radius=0.17)
    for v in res_h["verts"]:
        v.co = Vector((v.co.x * 1.15 + 0.54, v.co.y * 0.92, v.co.z * 0.90 + 0.34))
    for lx, ly in [(0.26, 0.32), (0.26, -0.32), (-0.28, 0.30), (-0.28, -0.30)]:
        res_l = bmesh.ops.create_uvsphere(bm_body, u_segments=12, v_segments=8, radius=0.12)
        for v in res_l["verts"]:
            v.co = Vector((v.co.x + lx, v.co.y + ly, v.co.z * 1.25 + 0.13))
    create_mesh_obj("TurtleBody", bm_body, skin_mat, lambda p: (0.44, 0.52, 0.36))

    bpy.ops.mesh.primitive_torus_add(major_radius=0.13, minor_radius=0.045, location=(0.42, 0, 0.29), rotation=(0, 0.45, 0))
    bpy.context.active_object.data.materials.append(scarf_mat)

    for idx, ey in enumerate((-0.095, 0.095)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.030, location=(0.712, ey, 0.396))
        eye_obj = bpy.context.active_object
        eye_obj.name = f"TurtleEye_{idx}"
        for p in eye_obj.data.polygons:
            p.use_smooth = True
        eye_obj.data.materials.append(eye_mat)

        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2,
            radius=0.0085,
            location=(0.734, ey * 1.12, 0.408),
        )
        fleck_obj = bpy.context.active_object
        fleck_obj.name = f"TurtleEyeCatchlight_{idx}"
        for p in fleck_obj.data.polygons:
            p.use_smooth = True
        fleck_obj.data.materials.append(catchlight_mat)
    export_glb("resident_turtle.glb")


def build_resident_fox():
    clear_scene()
    fur_mat = make_mat("FoxFur", roughness=0.84, use_vcol=True)
    eye_mat = make_mat("FoxEye", base_color=(0.03, 0.025, 0.03, 1.0), roughness=0.10, use_vcol=False)
    catchlight_mat = make_mat(
        "EyeCatchlight",
        base_color=(1.0, 0.96, 0.86, 1.0),
        roughness=0.18,
        emissive=(1.0, 0.94, 0.82),
        emissive_strength=0.55,
        use_vcol=False,
    )

    # Organic seated fox torso + head + tapered snout
    bm = bmesh.new()
    torso = [(0.24, 0.0), (0.28, 0.22), (0.23, 0.48), (0.15, 0.68), (0.19, 0.84), (0.14, 0.96)]
    rings = [
        [(math.cos(i * math.tau / 16) * r, math.sin(i * math.tau / 16) * r * 1.08, z) for i in range(16)]
        for r, z in torso
    ]
    loft_rings(bm, rings, closed_caps=True)

    # Tapered snout pointing +X
    snout_rings = [
        [(x, math.cos(i * math.tau / 12) * r, 0.80 + math.sin(i * math.tau / 12) * r * 0.8) for i in range(12)]
        for x, r in [(0.14, 0.11), (0.28, 0.06), (0.36, 0.025)]
    ]
    loft_rings(bm, snout_rings, closed_caps=True)

    # Fluffy curved tail with white tip
    tail_pts = [(-0.18, 0.0, 0.16, 0.09), (-0.42, 0.08, 0.24, 0.14), (-0.54, 0.22, 0.42, 0.12), (-0.48, 0.32, 0.58, 0.04)]
    tail_rings = [
        [(x + math.cos(i * math.tau / 12) * r * 0.6, y + math.sin(i * math.tau / 12) * r, z + math.cos(i * math.tau / 12) * r * 0.6)
         for i in range(12)]
        for x, y, z, r in tail_pts
    ]
    loft_rings(bm, tail_rings, closed_caps=True)

    # Pointed fox ears
    for ey in (-0.11, 0.11):
        res_e = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.07, radius2=0.012, depth=0.22)
        for v in res_e["verts"]:
            v.co += Vector((0.02, ey, 1.04))

    def fox_col(p):
        if p.x < -0.45 and p.z > 0.44:
            return (0.94, 0.90, 0.84)  # White tail tip
        if p.x > 0.08 and p.z < 0.68:
            return (0.92, 0.86, 0.78)  # Cream chest fur
        if p.z > 1.08:
            return (0.22, 0.15, 0.12)  # Dark ear tips
        return (0.78, 0.36, 0.18)

    create_mesh_obj("FoxBody", bm, fur_mat, fox_col)

    for idx, ey in enumerate((-0.108, 0.108)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.028, location=(0.195, ey, 0.868))
        eye_obj = bpy.context.active_object
        eye_obj.name = f"FoxEye_{idx}"
        for p in eye_obj.data.polygons:
            p.use_smooth = True
        eye_obj.data.materials.append(eye_mat)

        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2,
            radius=0.008,
            location=(0.214, ey * 1.10, 0.879),
        )
        fleck_obj = bpy.context.active_object
        fleck_obj.name = f"FoxEyeCatchlight_{idx}"
        for p in fleck_obj.data.polygons:
            p.use_smooth = True
        fleck_obj.data.materials.append(catchlight_mat)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.024, location=(0.366, 0.0, 0.802))
    nose_obj = bpy.context.active_object
    nose_obj.name = "FoxNose"
    for p in nose_obj.data.polygons:
        p.use_smooth = True
    nose_obj.data.materials.append(eye_mat)
    export_glb("resident_fox.glb")


def build_camp_hearth_stump():
    clear_scene()
    bark_mat = make_mat("StumpBark", roughness=0.88, use_vcol=True)
    bm = bmesh.new()
    rings = []
    for z, base_r, flare in [(0.0, 0.56, 0.12), (0.14, 0.46, 0.06), (0.34, 0.42, 0.025), (0.50, 0.43, 0.02), (0.54, 0.40, 0.01)]:
        rings.append([
            (math.cos(i * math.tau / 28) * (base_r + math.sin(i * math.tau * 5 / 28) * flare + math.cos(i * math.tau * 11 / 28) * 0.012),
             math.sin(i * math.tau / 28) * (base_r + math.sin(i * math.tau * 5 / 28) * flare + math.cos(i * math.tau * 11 / 28) * 0.012),
             z)
            for i in range(28)
        ])
    loft_rings(bm, rings, closed_caps=True)
    create_mesh_obj(
        "HearthStump",
        bm,
        bark_mat,
        lambda p: (0.68, 0.55, 0.38) if p.z > 0.51 else (0.26, 0.19, 0.14),
    )
    export_glb("camp_hearth_stump.glb")


def build_camp_campfire_ring():
    clear_scene()
    stone_mat = make_mat("RiverStone", roughness=0.84, use_vcol=True)
    wood_mat = make_mat("CharredLog", roughness=0.86, use_vcol=True)
    ember_mat = make_mat("EmberBed", base_color=(1.0, 0.45, 0.12, 1.0), roughness=0.55,
                         emissive=(1.0, 0.38, 0.08), emissive_strength=2.2, use_vcol=False)

    # 12 organic river stones ringing the hearth
    bm_stones = bmesh.new()
    for i in range(12):
        a = i * math.tau / 12
        r = 0.72 + (i % 2) * 0.04
        res = bmesh.ops.create_icosphere(bm_stones, subdivisions=2, radius=0.16 + (i % 3) * 0.025)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 1.15 + math.cos(a) * r, v.co.y * 0.95 + math.sin(a) * r, max(0.0, v.co.z * 0.72 + 0.09)))
    create_mesh_obj("CampStones", bm_stones, stone_mat, lambda p: (0.34, 0.37, 0.38))

    # 6 radial notched logs charred near center
    bm_logs = bmesh.new()
    for i in range(6):
        a = i * math.tau / 6 + 0.25
        res = bmesh.ops.create_cone(bm_logs, cap_ends=True, segments=8, radius1=0.075, radius2=0.055, depth=0.85)
        for v in res["verts"]:
            lx, ly, lz = v.co.z + 0.25, v.co.x, v.co.y + 0.10 + (0.45 - v.co.z) * 0.18
            v.co = Vector((lx * math.cos(a) - ly * math.sin(a), lx * math.sin(a) + ly * math.cos(a), lz))
    create_mesh_obj(
        "CampLogs",
        bm_logs,
        wood_mat,
        lambda p: (0.10, 0.08, 0.08) if math.hypot(p.x, p.y) < 0.26 else (0.30, 0.21, 0.14),
    )

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.32, location=(0, 0, 0.06))
    bpy.context.active_object.scale = (1.0, 1.0, 0.35)
    bpy.context.active_object.data.materials.append(ember_mat)
    export_glb("camp_campfire_ring.glb")


def build_garden_stone_lantern():
    clear_scene()
    stone_mat = make_mat("GardenLanternStone", roughness=0.85, use_vcol=True)
    glow_mat = make_mat("GardenLanternGlow", base_color=(1.0, 0.86, 0.56, 1.0), roughness=0.35,
                        emissive=(1.0, 0.74, 0.36), emissive_strength=2.0, use_vcol=False)

    # Traditional East-Asian carved pagoda stone lantern (base -> pillar -> firebox -> curved eaves -> finial)
    profile = [
        (0.42, 0.0), (0.36, 0.16), (0.18, 0.24), (0.16, 0.96), (0.32, 1.06), (0.28, 1.12),
        (0.22, 1.14), (0.22, 1.48), (0.56, 1.56), (0.44, 1.72), (0.14, 1.88), (0.10, 1.96), (0.02, 2.08),
    ]
    bm = bmesh.new()
    rings = [[(math.cos(i * math.tau / 6) * r, math.sin(i * math.tau / 6) * r, z) for i in range(6)] for r, z in profile]
    loft_rings(bm, rings, closed_caps=True)
    create_mesh_obj("StoneLantern", bm, stone_mat, lambda p: (0.42, 0.45, 0.42) if p.z > 0.3 else (0.30, 0.36, 0.30), bevel_offset=0.015)

    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.17, depth=0.32, location=(0, 0, 1.31))
    bpy.context.active_object.name = "LanternFirebox"
    bpy.context.active_object.data.materials.append(glow_mat)
    export_glb("garden_stone_lantern.glb")


def build_garden_bridge_post():
    clear_scene()
    wood_mat = make_mat("BridgePostWood", roughness=0.72, use_vcol=True)
    bronze_mat = make_mat("BridgePostBronze", base_color=(0.64, 0.49, 0.30, 1.0), roughness=0.32, metallic=0.82, use_vcol=False)

    bm = bmesh.new()
    rings = [
        [(math.cos(i * math.tau / 8) * r, math.sin(i * math.tau / 8) * r, z) for i in range(8)]
        for r, z in [(0.14, 0.0), (0.12, 0.98), (0.15, 1.04), (0.11, 1.10), (0.14, 1.22), (0.09, 1.32), (0.02, 1.38)]
    ]
    loft_rings(bm, rings, closed_caps=True)
    create_mesh_obj("BridgePost", bm, wood_mat, lambda p: (0.34, 0.22, 0.15), bevel_offset=0.01)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.135, minor_radius=0.018, location=(0, 0, 1.04))
    bpy.context.active_object.data.materials.append(bronze_mat)
    export_glb("garden_bridge_post.glb")


if __name__ == "__main__":
    build_resident_turtle()
    build_resident_fox()
    build_camp_hearth_stump()
    build_camp_campfire_ring()
    build_garden_stone_lantern()
    build_garden_bridge_post()
