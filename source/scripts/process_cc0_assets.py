import bpy
import bmesh
import math
import os
from pathlib import Path
from mathutils import Vector

SRC_BASE = os.environ.get("VALLEY_POLYHAVEN_INPUT", str(Path(__file__).resolve().parents[2] / "polyhaven"))
OUT_DIR = str(Path(__file__).resolve().parents[1] / "models")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def sample_image_to_vertex_colors(obj, img, tint_fn=None):
    mesh = obj.data
    uv_layer = mesh.uv_layers.active.data if mesh.uv_layers.active else None
    pixels = None
    w = h = 0
    if img and img.size[0] > 0 and img.size[1] > 0:
        w, h = img.size[0], img.size[1]
        pixels = list(img.pixels)

    if "Col" in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes["Col"])
    col_attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")

    # Compute local bounds for subtle AO / moss gradient
    verts = [v.co for v in mesh.vertices]
    min_z = min(v.z for v in verts)
    max_z = max(v.z for v in verts)
    span_z = max(1e-4, max_z - min_z)

    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            loop = mesh.loops[loop_idx]
            v = mesh.vertices[loop.vertex_index]
            r, g, b = 0.72, 0.72, 0.70
            if pixels and uv_layer:
                uv = uv_layer[loop_idx].uv
                u = uv.x % 1.0
                vv = uv.y % 1.0
                px = min(w - 1, max(0, int(u * w)))
                py = min(h - 1, max(0, int(vv * h)))
                idx = (py * w + px) * 4
                r, g, b = pixels[idx], pixels[idx + 1], pixels[idx + 2]
            nz = (v.co.z - min_z) / span_z
            upness = max(0.0, v.normal.z)
            if tint_fn:
                r, g, b = tint_fn(r, g, b, nz, upness, v.co)
            col_attr.data[loop_idx].color = (r, g, b, 1.0)
    mesh.color_attributes.active_color = col_attr


def apply_curvature_ao_to_vcol(obj, layer_name="Col", cavity_darkness=0.22, ridge_boost=0.05):
    """Shade existing corner colors using signed, one-ring mesh curvature."""
    mesh = obj.data
    layer = mesh.color_attributes[layer_name]
    vertices = mesh.vertices
    normals = [v.normal for v in vertices]
    sums = [0.0] * len(vertices)
    counts = [0] * len(vertices)
    for edge in mesh.edges:
        a, b = edge.vertices
        direction = vertices[b].co - vertices[a].co
        if direction.length_squared == 0.0:
            continue
        direction.normalize()
        sums[a] += direction.dot(normals[a])
        sums[b] -= direction.dot(normals[b])
        counts[a] += 1
        counts[b] += 1

    factors = []
    for total, count in zip(sums, counts):
        # Amplify the averaged edge projection so shallow folds remain visible.
        concavity = 4.0 * total / max(1, count)
        factors.append(1.0 - cavity_darkness * min(1.0, max(0.0, concavity))
                       + ridge_boost * min(1.0, max(0.0, -concavity)))
    for loop, corner in zip(mesh.loops, layer.data):
        r, g, b, a = corner.color
        factor = factors[loop.vertex_index]
        corner.color = (*(min(1.0, max(0.0, c * factor)) for c in (r, g, b)), a)


def find_diffuse_image(obj):
    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                name = node.image.name.lower()
                if "diff" in name or "col" in name or "albedo" in name:
                    return node.image
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                return node.image
    return None


def weld_and_make_watertight(obj, dist=0.002, close_open_shell=False):
    """Weld split glTF UV-seam vertices before decimation so collapse never opens cracks."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=dist)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    if close_open_shell:
        b_edges = [e for e in bm.edges if e.is_boundary]
        if b_edges:
            b_verts = list({v for e in b_edges for v in e.verts})
            center = sum((v.co for v in b_verts), Vector()) / len(b_verts)
            # Offset back center slightly inward so rock_face_01 forms a solid volume
            back_v = bm.verts.new(Vector((center.x, center.y + 0.45, center.z)))
            for e in b_edges:
                try:
                    bm.faces.new((e.verts[0], e.verts[1], back_v))
                except ValueError:
                    pass
    else:
        b_edges = [e for e in bm.edges if e.is_boundary]
        if b_edges:
            bmesh.ops.holes_fill(bm, edges=b_edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def count_boundary_edges(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    n = sum(1 for e in bm.edges if e.is_boundary)
    bm.free()
    return n


def voxel_remesh_watertight(obj, voxel_size=0.055):
    """Voxel-remesh into a guaranteed 100% watertight single-surface solid with zero cracks."""
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new(name="VoxelRemesh", type="REMESH")
    mod.mode = "VOXEL"
    mod.voxel_size = voxel_size
    mod.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def decimate_object(obj, target_tris, watertight=True, close_open_shell=False, remesh_voxel=0.0):
    if watertight:
        weld_and_make_watertight(obj, dist=0.002, close_open_shell=close_open_shell)
        if remesh_voxel > 0.0:
            voxel_remesh_watertight(obj, voxel_size=remesh_voxel)
    tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    if tris > target_tris:
        ratio = max(0.005, target_tris / float(tris))
        mod = obj.modifiers.new(name="Decimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if watertight:
        weld_and_make_watertight(obj, dist=0.001, close_open_shell=False)


def normalize_bounds(obj, center_xy=True, z_mode="center", target_radius=1.0, z_min_target=0.0):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    verts = obj.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx = (min(xs) + max(xs)) * 0.5 if center_xy else 0.0
    cy = (min(ys) + max(ys)) * 0.5 if center_xy else 0.0
    if z_mode == "center":
        cz = (min(zs) + max(zs)) * 0.5
    elif z_mode == "bottom":
        cz = min(zs)
    else:
        cz = 0.0
    for v in verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= cz

    if target_radius is not None:
        max_r = max(math.sqrt(v.co.x * v.co.x + v.co.y * v.co.y) for v in verts)
        half_z = (max(v.co.z for v in verts) - min(v.co.z for v in verts)) * 0.5
        s = target_radius / max(1e-4, max(max_r, half_z))
        for v in verts:
            v.co *= s
    if z_mode == "bottom" and z_min_target != 0.0:
        for v in verts:
            v.co.z += z_min_target
    obj.data.update()


def set_smooth_and_strip_materials(obj, keep_uv=True):
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.clear()
    if not keep_uv:
        while mesh.uv_layers:
            mesh.uv_layers.remove(mesh.uv_layers[0])


def export_glb(objs, out_name, export_materials="NONE"):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    out_path = os.path.join(OUT_DIR, out_name)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials=export_materials,
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in objs if o.type == "MESH")
    b_edges = sum(count_boundary_edges(o) for o in objs if o.type == "MESH")
    print(f"Exported {out_name}: {tris} tris, {size_kb:.1f} KB, boundary_edges={b_edges}")


def process_rock_cliff():
    # Use rock_moss_set_01_rock06 (true 3D closed rock volume) for rock_cliff.glb so it is 100% watertight
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_BASE, "rock_moss_set_01", "rock_moss_set_01.gltf"))
    obj = bpy.data.objects.get("rock_moss_set_01_rock06")
    for o in list(bpy.context.scene.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)
    img = find_diffuse_image(obj)
    decimate_object(obj, 560, watertight=True, remesh_voxel=0.055)
    # Normalize to match ravine strata(): height ~ 0..1.05, width/depth ~ [-1, 1]
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    verts = obj.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
    min_z, max_z = min(zs), max(zs)
    sx = 2.0 / max(1e-4, max(xs) - min(xs))
    sy = 2.0 / max(1e-4, max(ys) - min(ys))
    sz = 1.12 / max(1e-4, max_z - min_z)
    for v in verts:
        v.co.x = (v.co.x - cx) * sx
        v.co.y = (v.co.y - cy) * sy
        v.co.z = (v.co.z - min_z) * sz - 0.10
    obj.data.update()

    def rock_tint(r, g, b, nz, upness, co):
        # Lift scanned albedo to match the brighter neutral/slate vertex color expected by rockMaterial
        luma = 0.3 * r + 0.6 * g + 0.1 * b
        base = 0.68 + 0.42 * luma
        moss_r, moss_g, moss_b = 0.70, 0.78, 0.62
        m = min(1.0, upness * 0.55 * (0.4 + 0.6 * nz))
        return (
            base * (1.0 - m) + moss_r * m,
            base * (1.0 - m) + moss_g * m,
            (base * 1.04) * (1.0 - m) + moss_b * m,
        )

    sample_image_to_vertex_colors(obj, img, rock_tint)
    apply_curvature_ao_to_vcol(obj)
    set_smooth_and_strip_materials(obj, keep_uv=True)
    export_glb([obj], "rock_cliff.glb", "NONE")

    # Closed 3D crag variant from rock_moss_set_01_rock01
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_BASE, "rock_moss_set_01", "rock_moss_set_01.gltf"))
    crag = bpy.data.objects.get("rock_moss_set_01_rock01")
    for o in list(bpy.context.scene.objects):
        if o != crag:
            bpy.data.objects.remove(o, do_unlink=True)
    c_img = find_diffuse_image(crag)
    decimate_object(crag, 440, watertight=True, remesh_voxel=0.055)
    bpy.context.view_layer.objects.active = crag
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    c_verts = crag.data.vertices
    xs = [v.co.x for v in c_verts]
    ys = [v.co.y for v in c_verts]
    zs = [v.co.z for v in c_verts]
    cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
    min_z, max_z = min(zs), max(zs)
    sx = 2.0 / max(1e-4, max(xs) - min(xs))
    sy = 2.0 / max(1e-4, max(ys) - min(ys))
    sz = 1.10 / max(1e-4, max_z - min_z)
    for v in c_verts:
        v.co.x = (v.co.x - cx) * sx
        v.co.y = (v.co.y - cy) * sy
        v.co.z = (v.co.z - min_z) * sz - 0.10
    crag.data.update()
    sample_image_to_vertex_colors(crag, c_img, rock_tint)
    apply_curvature_ao_to_vcol(crag)
    set_smooth_and_strip_materials(crag, keep_uv=True)
    export_glb([crag], "rock_crag.glb", "NONE")


def process_boulders():
    def boulder_tint(r, g, b, nz, upness, co):
        luma = 0.3 * r + 0.6 * g + 0.1 * b
        shade = 0.68 + 0.44 * luma
        lichen = min(1.0, max(0.0, upness * 0.65 * (0.3 + 0.7 * nz)))
        return (
            shade * 0.94 * (1 - lichen) + 0.64 * lichen,
            shade * 0.97 * (1 - lichen) + 0.69 * lichen,
            shade * 1.02 * (1 - lichen) + 0.52 * lichen,
        )

    for mesh_name, out_name in [
        ("rock_moss_set_01_rock05", "rock_boulder_a.glb"),
        ("rock_moss_set_01_rock02", "rock_boulder_b.glb"),
        ("rock_moss_set_01_rock04", "rock_boulder_c.glb"),
    ]:
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_BASE, "rock_moss_set_01", "rock_moss_set_01.gltf"))
        target = bpy.data.objects.get(mesh_name)
        for o in list(bpy.context.scene.objects):
            if o != target:
                bpy.data.objects.remove(o, do_unlink=True)
        img = find_diffuse_image(target)
        decimate_object(target, 340, watertight=True, remesh_voxel=0.055)
        normalize_bounds(target, center_xy=True, z_mode="center", target_radius=1.0)
        sample_image_to_vertex_colors(target, img, boulder_tint)
        apply_curvature_ao_to_vcol(target)
        set_smooth_and_strip_materials(target, keep_uv=True)
        export_glb([target], out_name, "NONE")


def process_dead_trunk_and_stump():
    # Fallen log: orient its longest axis along Blender Z (= Three.js +Y) from -0.5 to +0.5, radius ~ 1.0
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_BASE, "dead_tree_trunk", "dead_tree_trunk.gltf"))
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    img = find_diffuse_image(obj)
    decimate_object(obj, 620)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # dead_tree_trunk dims were (3.051, 0.278, 0.29) -> X is length! Rotate Y by -90 deg so X maps to +Z (Three.js +Y)
    obj.rotation_euler = (0.0, -math.pi * 0.5, 0.0)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    verts = obj.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx, cy, cz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5
    len_z = max(1e-4, max(zs) - min(zs))
    rad_xy = max(1e-4, max(max(xs) - min(xs), max(ys) - min(ys)) * 0.5)
    for v in verts:
        v.co.x = (v.co.x - cx) / rad_xy
        v.co.y = (v.co.y - cy) / rad_xy
        v.co.z = (v.co.z - cz) / len_z
    obj.data.update()

    def bark_tint(r, g, b, nz, upness, co):
        # Warm bleached/mossy deadwood tint
        return (min(1.0, r * 1.45 + 0.14), min(1.0, g * 1.42 + 0.13), min(1.0, b * 1.35 + 0.10))

    sample_image_to_vertex_colors(obj, img, bark_tint)
    apply_curvature_ao_to_vcol(obj)
    set_smooth_and_strip_materials(obj, keep_uv=True)
    export_glb([obj], "fallen_log.glb", "NONE")

    # Tree stump: natural height ~ 0.6m, diameter ~ 1.4m, bottom at z=-0.06 so it sinks cleanly into slope
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_BASE, "tree_stump_01", "tree_stump_01.gltf"))
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    img = find_diffuse_image(obj)
    decimate_object(obj, 520)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    verts = obj.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx, cy = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5
    min_z = min(zs)
    for v in verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= min_z + 0.05
    obj.data.update()
    sample_image_to_vertex_colors(obj, img, bark_tint)
    apply_curvature_ao_to_vcol(obj)
    set_smooth_and_strip_materials(obj, keep_uv=True)
    export_glb([obj], "tree_stump.glb", "NONE")


def process_lantern():
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC_BASE, "wooden_lantern_01", "wooden_lantern_01.gltf"))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    decimate_object(obj, 750, watertight=False)
    # Center lantern body at origin, normalized so total height ~ 0.42 (matches lantern size ~1.0 in scene.js)
    verts = obj.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx, cy, cz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5
    span_z = max(1e-4, max(zs) - min(zs))
    s = 0.44 / span_z
    for v in verts:
        v.co.x = (v.co.x - cx) * s
        v.co.y = (v.co.y - cy) * s
        v.co.z = (v.co.z - cz) * s
    obj.data.update()

    # Replace materials with lightweight procedural materials: dark weathered timber & warm amber glass
    wood_mat = bpy.data.materials.new("LanternWood")
    wood_mat.use_nodes = True
    bsdf = wood_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.18, 0.14, 0.12, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.72
    bsdf.inputs["Metallic"].default_value = 0.15

    glass_mat = bpy.data.materials.new("LanternAmberGlass")
    glass_mat.use_nodes = True
    g_bsdf = glass_mat.node_tree.nodes.get("Principled BSDF")
    g_bsdf.inputs["Base Color"].default_value = (1.0, 0.92, 0.72, 1.0)
    g_bsdf.inputs["Roughness"].default_value = 0.30
    g_bsdf.inputs["Emission Color"].default_value = (1.0, 0.67, 0.32, 1.0)
    g_bsdf.inputs["Emission Strength"].default_value = 3.2

    for i, slot in enumerate(obj.material_slots):
        if slot.material and "glass" in slot.material.name.lower():
            slot.material = glass_mat
        else:
            slot.material = wood_mat

    for p in obj.data.polygons:
        p.use_smooth = False
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    colors = obj.data.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    for corner in colors.data:
        corner.color = (1.0, 1.0, 1.0, 1.0)
    obj.data.color_attributes.active_color = colors
    apply_curvature_ao_to_vcol(obj)
    export_glb([obj], "lantern.glb", "EXPORT")


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    process_rock_cliff()
    process_boulders()
    process_dead_trunk_and_stump()
    process_lantern()
    print("ALL CC0 ASSETS PROCESSED")
