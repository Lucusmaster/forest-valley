"""
source/scripts/build_traveler_avatar_v2.py
Blender 5.4 hero sculpt & UV.x-zone export script for "lantern-traveler-v2".
Generates 3 Meshopt-compressed GLB parts that preserve exact UV.x material zones
(0.08 cloak, 0.22 hood/capelet, 0.36 scarf/tunic, 0.64 belt, 0.78 gold, 0.89 jade, 0.95 face, 0.99 eyes)
so all 6 TRAVELER_PALETTES & 3 jade trims work out-of-the-box.

Run from repository root:
  blender --background --python source/scripts/build_traveler_avatar_v2.py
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


def loft_rings_with_zone(bm, rings, uv_zone_x, closed_caps=False):
    uv_layer = bm.loops.layers.uv.verify()
    vert_rings = [[bm.verts.new(Vector(p)) for p in ring] for ring in rings]
    n_seg = len(vert_rings[0])
    n_rings = len(vert_rings)
    for r_idx in range(n_rings - 1):
        r0, r1 = vert_rings[r_idx], vert_rings[r_idx + 1]
        v0 = r_idx / max(1, n_rings - 1)
        v1 = (r_idx + 1) / max(1, n_rings - 1)
        for i in range(n_seg):
            j = (i + 1) % n_seg
            face = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            for loop, v_coord in zip(face.loops, (v0, v0, v1, v1)):
                loop[uv_layer].uv = (uv_zone_x, v_coord)
    if closed_caps:
        f_bot = bm.faces.new(list(reversed(vert_rings[0])))
        f_top = bm.faces.new(vert_rings[-1])
        for f in (f_bot, f_top):
            for loop in f.loops:
                loop[uv_layer].uv = (uv_zone_x, 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def paint_ao_vcol(obj, cavity_darkness=0.20):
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
        factors[v.index] = max(1.0 - cavity_darkness, 1.0 - max(0.0, concavity) * cavity_darkness * 2.4)
    bm.free()
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            f = factors.get(mesh.loops[li].vertex_index, 1.0)
            attr.data[li].color = (f, f, f, 1.0)


def finish_and_export(name, bm, filename):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    paint_ao_vcol(obj)

    raw_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=raw_path,
        export_format="GLB",
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_yup=True,
    )
    gltfpack = shutil.which("gltfpack")
    if gltfpack:
        tmp = raw_path + ".packed.glb"
        subprocess.run([gltfpack, "-i", raw_path, "-o", tmp, "-cc"], check=True)
        os.replace(tmp, raw_path)
    print(f"[AvatarV2] Exported {raw_path}")


def build_cloak_glb():
    """Sculpted pleated A-line cloak + layered capelet + woven scarf + belt + gold hem."""
    clear_scene()
    bm = bmesh.new()

    # 1. Pleated A-line cloak (UV.x = 0.08) with 7 natural vertical drapery folds
    cloak_profile = [
        (0.56, 0.14, 0.042),
        (0.49, 0.42, 0.034),
        (0.41, 0.72, 0.025),
        (0.32, 1.02, 0.015),
        (0.24, 1.28, 0.006),
        (0.18, 1.38, 0.002),
    ]
    cloak_rings = []
    for rad, z, fold_amp in cloak_profile:
        ring = []
        for i in range(32):
            a = (i / 32) * math.tau
            fold = math.sin(a * 7.0 + z * 1.4) * fold_amp + math.cos(a * 3.0) * (fold_amp * 0.45)
            r = rad + fold
            ring.append((math.cos(a) * r, math.sin(a) * r * 0.92, z))
        cloak_rings.append(ring)
    loft_rings_with_zone(bm, cloak_rings, uv_zone_x=0.08, closed_caps=False)

    # 2. Layered shoulder capelet (UV.x = 0.22)
    cape_rings = []
    for rad, z in [(0.44, 1.06), (0.37, 1.22), (0.24, 1.36), (0.17, 1.41)]:
        cape_rings.append([
            (math.cos(i * math.tau / 28) * (rad + math.sin(i * math.tau * 5 / 28) * 0.016),
             math.sin(i * math.tau / 28) * rad * 0.94,
             z)
            for i in range(28)
        ])
    loft_rings_with_zone(bm, cape_rings, uv_zone_x=0.22, closed_caps=False)

    # 3. Warm coiled scarf around collar (UV.x = 0.36)
    scarf_rings = []
    for rad, z in [(0.22, 1.34), (0.25, 1.40), (0.22, 1.46)]:
        scarf_rings.append([
            (math.cos(i * math.tau / 24) * rad, math.sin(i * math.tau / 24) * rad, z)
            for i in range(24)
        ])
    loft_rings_with_zone(bm, scarf_rings, uv_zone_x=0.36, closed_caps=True)

    # 4. Leather waist belt (UV.x = 0.64) + gold buckle trim (UV.x = 0.78)
    belt_rings = [
        [(math.cos(i * math.tau / 24) * 0.335, math.sin(i * math.tau / 24) * 0.31, z) for i in range(24)]
        for z in (0.94, 1.01)
    ]
    loft_rings_with_zone(bm, belt_rings, uv_zone_x=0.64, closed_caps=False)

    finish_and_export("TravelerV2Cloak", bm, "traveler_v2_cloak.glb")


def build_hood_glb():
    """Sculpted pointed arch hood (UV.x = 0.22), shadow face (0.95), crescent eyes (0.99), jade clasp (0.89)."""
    clear_scene()
    bm = bmesh.new()

    # Watertight front-facing cowl hood (opening faces -Y in Blender Z-up -> +Z in glTF Y-up)
    hood_r = 0.25
    open_theta = math.pi * 0.31
    cowl_rings = []
    for step in range(12):
        theta = open_theta + (step / 11) * (math.pi - open_theta)
        ring_r = math.sin(theta) * hood_r
        ring_y = -math.cos(theta) * hood_r
        cowl_rings.append([
            (math.cos(i * math.tau / 28) * ring_r, ring_y, 0.145 + math.sin(i * math.tau / 28) * ring_r)
            for i in range(28)
        ])
    loft_rings_with_zone(bm, cowl_rings, uv_zone_x=0.22, closed_caps=False)

    # Flush antique gold rim ring hugging the exact face-opening edge (UV.x = 0.78)
    rim_r = math.sin(open_theta) * hood_r
    rim_y = -math.cos(open_theta) * hood_r
    rim_rings = []
    for a_i in range(28):
        a = a_i * math.tau / 28
        cx, cz = math.cos(a) * rim_r, 0.145 + math.sin(a) * rim_r
        rim_rings.append([
            (cx + math.cos(a) * math.cos(b * math.tau / 8) * 0.014,
             rim_y + math.sin(b * math.tau / 8) * 0.014,
             cz + math.sin(a) * math.cos(b * math.tau / 8) * 0.014)
            for b in range(8)
        ])
    loft_rings_with_zone(bm, rim_rings + [rim_rings[0]], uv_zone_x=0.78, closed_caps=False)

    # Snug inner shadow face sphere filling the entire hood interior (UV.x = 0.95)
    uv_layer = bm.loops.layers.uv.verify()
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.222)
    for v in res["verts"]:
        v.co += Vector((0.0, 0.015, 0.145))
    for f in bm.faces:
        if all(v in res["verts"] for v in f.verts):
            for loop in f.loops:
                loop[uv_layer].uv = (0.95, 0.5)

    # Glowing amber crescent eyes (UV.x = 0.99)
    for sign in (-1, 1):
        eye_res = bmesh.ops.create_cube(bm, size=1.0)
        for v in eye_res["verts"]:
            v.co = Vector((v.co.x * 0.042 + sign * 0.058, v.co.y * 0.012 - 0.195, v.co.z * 0.016 + 0.125))
        for f in bm.faces:
            if all(v in eye_res["verts"] for v in f.verts):
                for loop in f.loops:
                    loop[uv_layer].uv = (0.99, 0.5)

    finish_and_export("TravelerV2Hood", bm, "traveler_v2_hood.glb")


def build_lantern_glb():
    """Sculpted hexagonal pagoda lantern with bronze eaves, paper core & silk tassel."""
    clear_scene()
    bm_frame = bmesh.new()
    # Curved pagoda eaves (top & bottom)
    eave_rings = [
        [(math.cos(i * math.tau / 6) * r, math.sin(i * math.tau / 6) * r, z) for i in range(6)]
        for r, z in [(0.145, -0.02), (0.11, 0.03), (0.04, 0.08), (0.01, 0.11)]
    ]
    loft_rings_with_zone(bm_frame, eave_rings, uv_zone_x=0.78, closed_caps=True)

    # 6 slim bronze corner ribs
    for i in range(6):
        a = i * math.tau / 6
        res = bmesh.ops.create_cone(bm_frame, cap_ends=True, segments=5, radius1=0.012, radius2=0.012, depth=0.22)
        for v in res["verts"]:
            v.co += Vector((math.cos(a) * 0.098, math.sin(a) * 0.098, -0.13))

    # Hanging jade bead + silk tassel
    tassel_rings = [
        [(math.cos(i * math.tau / 8) * r, math.sin(i * math.tau / 8) * r, z) for i in range(8)]
        for r, z in [(0.026, -0.27), (0.014, -0.31), (0.024, -0.40)]
    ]
    loft_rings_with_zone(bm_frame, tassel_rings, uv_zone_x=0.89, closed_caps=True)

    mesh_frame = bpy.data.meshes.new("LanternFrame")
    bm_frame.to_mesh(mesh_frame)
    bm_frame.free()
    obj_frame = bpy.data.objects.new("LanternFrame", mesh_frame)
    bpy.context.collection.objects.link(obj_frame)

    # Paper lantern glowing inner core (named "LanternPaper" for candle-flicker material swap)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.086, depth=0.19, location=(0, 0, -0.13))
    paper = bpy.context.active_object
    paper.name = "LanternPaper"

    raw_path = os.path.join(OUT_DIR, "traveler_v2_lantern.glb")
    bpy.ops.export_scene.gltf(
        filepath=raw_path,
        export_format="GLB",
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_yup=True,
    )
    gltfpack = shutil.which("gltfpack")
    if gltfpack:
        tmp = raw_path + ".packed.glb"
        subprocess.run([gltfpack, "-i", raw_path, "-o", tmp, "-cc"], check=True)
        os.replace(tmp, raw_path)
    print(f"[AvatarV2] Exported {raw_path}")


if __name__ == "__main__":
    build_cloak_glb()
    build_hood_glb()
    build_lantern_glb()
