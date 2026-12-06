"""
source/scripts/studio_mesh_polish.py
Shared Blender 5.4 Studio-Grade Mesh Polishing Library for ALL Forest Valley GLB assets.
Provides:
  - Catmull-Clark Subdivision Smoothing for organic creatures & cloth drapery
  - Weighted Normals + 2-Segment Bevel for architectural stone, wood & bronze
  - Smart UV Projection for crisp Three.js normalMap/roughnessMap compatibility
  - 2-Ring Curvature AO + Ground-Contact Darkening vertex color pass
  - Automatic gltfpack (-cc -kn -km) Meshopt compression preserving named nodes & materials
"""

import math
import os
import shutil
import subprocess
import bpy
import bmesh


def ensure_uv_map(obj):
    mesh = obj.data
    if mesh.uv_layers:
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")


def apply_subsurf_organic(obj, levels=1):
    mod = obj.modifiers.new(name="StudioSubsurf", type="SUBSURF")
    mod.subdivision_type = "CATMULL_CLARK"
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def apply_bevel_and_weighted_normals(obj, bevel_width=0.015, segments=2):
    bpy.context.view_layer.objects.active = obj
    bev = obj.modifiers.new(name="StudioBevel", type="BEVEL")
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(34.0)
    bev.width = bevel_width
    bev.segments = segments
    bev.use_clamp_overlap = True
    bpy.ops.object.modifier_apply(modifier=bev.name)

    wn = obj.modifiers.new(name="StudioWeightedNormal", type="WEIGHTED_NORMAL")
    wn.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=wn.name)


def bake_two_ring_ao_and_contact(obj, cavity_strength=0.26, contact_height=0.18, contact_darkness=0.22):
    mesh = obj.data
    attr = mesh.color_attributes.get("Col")
    if attr is None:
        attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
        for i in range(len(attr.data)):
            attr.data[i].color = (1.0, 1.0, 1.0, 1.0)

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    min_z = min((v.co.z for v in bm.verts), default=0.0)
    one_ring = {}
    for v in bm.verts:
        conc = 0.0
        for e in v.link_edges:
            d = e.other_vert(v).co - v.co
            if d.length > 1e-6:
                conc += (d / d.length).dot(v.normal)
        one_ring[v.index] = conc / max(1, len(v.link_edges))

    # 2-ring smooth averaging eliminates noisy per-vertex blotches
    vert_factor = {}
    for v in bm.verts:
        neighbors = [one_ring[e.other_vert(v).index] for e in v.link_edges]
        avg_conc = (one_ring[v.index] * 0.6 + (sum(neighbors) / max(1, len(neighbors))) * 0.4)
        ao = max(1.0 - cavity_strength, 1.0 - max(0.0, avg_conc) * cavity_strength * 2.4)
        # Subtle bottom contact occlusion where model meets the ground
        h_above = max(0.0, v.co.z - min_z)
        contact = 1.0 - contact_darkness * max(0.0, 1.0 - h_above / max(0.01, contact_height))
        vert_factor[v.index] = ao * contact
    bm.free()

    for poly in mesh.polygons:
        for li in poly.loop_indices:
            f = vert_factor.get(mesh.loops[li].vertex_index, 1.0)
            c = attr.data[li].color
            attr.data[li].color = (min(1.0, c[0] * f), min(1.0, c[1] * f), min(1.0, c[2] * f), c[3])


def polish_mesh_object(obj, profile="architecture"):
    if obj.type != "MESH" or not obj.data.polygons:
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True

    lower_name = obj.name.lower()
    if any(tok in lower_name for tok in ("eye", "catchlight", "nose")):
        ensure_uv_map(obj)
        return

    tri_count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if profile == "organic" and tri_count < 4500:
        apply_subsurf_organic(obj, levels=1)
    elif profile == "architecture" and tri_count < 6000:
        apply_bevel_and_weighted_normals(obj, bevel_width=0.014, segments=2)

    ensure_uv_map(obj)
    bake_two_ring_ao_and_contact(obj)


def export_polished_glb(out_path, webp_quality=86):
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=webp_quality,
        export_vertex_color="ACTIVE",
        export_yup=True,
    )
    gltfpack = shutil.which("gltfpack")
    if gltfpack:
        tmp = out_path + ".packed.glb"
        subprocess.run([gltfpack, "-i", out_path, "-o", tmp, "-cc", "-kn", "-km"], check=True)
        os.replace(tmp, out_path)
