import bpy
import bmesh
import math
import os
import sys
from pathlib import Path
from mathutils import Vector, Matrix

# Blender's --python entry point does not put sibling scripts on sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from process_cc0_assets import apply_curvature_ao_to_vcol

OUT_DIR = str(Path(__file__).resolve().parents[1] / "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.75, metalness=0.0, emissive=None, emissive_strength=0.0, alpha=1.0, use_vcol=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    if emissive:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    if use_vcol:
        attr = nt.nodes.new("ShaderNodeAttribute")
        attr.attribute_name = "Col"
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def create_mesh_obj(name, bm, mat=None, parent=None, location=(0, 0, 0), smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    obj.location = location
    if mat:
        obj.data.materials.append(mat)
    return obj


def paint_vcol(obj, color_fn):
    mesh = obj.data
    if "Col" in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes["Col"])
    col = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index]
            c = color_fn(v.co, v.normal)
            col.data[li].color = (c[0], c[1], c[2], 1.0)
    mesh.color_attributes.active_color = col
    apply_curvature_ao_to_vcol(obj)


def loft_rings(bm, rings, closed_caps=True):
    """rings: list of list of Vector (same vertex count per ring)."""
    n_ring = len(rings[0])
    bm_rings = []
    for ring in rings:
        bm_rings.append([bm.verts.new(p) for p in ring])
    faces = []
    for i in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[i], bm_rings[i + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            faces.append(bm.faces.new((r0[j], r0[jn], r1[jn], r1[j])))
    if closed_caps:
        c0 = bm.verts.new(sum(rings[0], Vector()) / n_ring)
        c1 = bm.verts.new(sum(rings[-1], Vector()) / n_ring)
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            faces.append(bm.faces.new((c0, bm_rings[0][jn], bm_rings[0][j])))
            faces.append(bm.faces.new((c1, bm_rings[-1][j], bm_rings[-1][jn])))
        bmesh.ops.recalc_face_normals(bm, faces=faces)
    return bm_rings


def export_glb(objs, out_name, export_materials="EXPORT"):
    bpy.ops.object.select_all(action="DESELECT")
    all_objs = []
    def gather(o):
        all_objs.append(o)
        for ch in o.children:
            gather(ch)
    for o in objs:
        gather(o)
    for o in all_objs:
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
    tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in all_objs if o.type == "MESH")
    print(f"Exported {out_name}: {tris} tris, {size_kb:.1f} KB")


# ---------------------------------------------------------------------------
# 1. WHITE HERON / EGRET (heron.glb)
# ---------------------------------------------------------------------------
def build_heron():
    clear_scene()
    plumage_mat = make_mat("HeronPlumage", (0.94, 0.90, 0.82), roughness=0.86, use_vcol=True)
    beak_mat = make_mat("HeronBeak", (0.78, 0.56, 0.22), roughness=0.25, use_vcol=True)
    leg_mat = make_mat("HeronLeg", (0.28, 0.24, 0.18), roughness=0.78)
    eye_mat = make_mat("HeronEye", (0.04, 0.04, 0.04), roughness=0.20)

    # Note: In Blender (X=right, Y=-ThreeJS_Z, Z=ThreeJS_Y).
    # So Three.js +Z forward = Blender -Y!
    root = bpy.data.objects.new("HeronRoot", None)
    bpy.context.collection.objects.link(root)

    body_grp = bpy.data.objects.new("Body", None)
    bpy.context.collection.objects.link(body_grp)
    body_grp.parent = root

    # Sculpted avian torso + folded tail
    bm = bmesh.new()
    # Spine from tail (-Z_three = +Y_bl) to chest (+Z_three = -Y_bl)
    torso_profile = [
        # (y_bl, z_bl, rx, rz_top, rz_bot)
        (0.38, 0.45, 0.014, 0.010, 0.010),  # tail tip
        (0.28, 0.47, 0.042, 0.024, 0.020),  # tail feathers
        (0.18, 0.49, 0.088, 0.068, 0.060),  # rump
        (0.06, 0.52, 0.132, 0.118, 0.125),  # mid body
        (-0.08, 0.54, 0.138, 0.122, 0.145), # deep chest keel
        (-0.20, 0.56, 0.098, 0.086, 0.098), # upper breast
        (-0.26, 0.60, 0.055, 0.050, 0.050), # neck base
    ]
    rings = []
    sides = 18
    for yb, zb, rx, rzt, rzb in torso_profile:
        ring = []
        for i in range(sides):
            a = i * math.tau / sides
            ca, sa = math.cos(a), math.sin(a)
            rz = rzt if sa >= 0 else rzb
            # subtle breast keel & flat back
            x = ca * rx
            z = zb + sa * rz
            if sa < -0.5:
                z -= 0.008 * abs(sa)
            ring.append(Vector((x, yb, z)))
        rings.append(ring)
    loft_rings(bm, rings, closed_caps=True)
    torso_obj = create_mesh_obj("Torso", bm, plumage_mat, parent=body_grp)
    paint_vcol(torso_obj, lambda co, n: (
        0.74 if co.y > 0.22 else (0.96 - 0.12 * max(0.0, -n.z)),
        0.72 if co.y > 0.22 else (0.93 - 0.13 * max(0.0, -n.z)),
        0.65 if co.y > 0.22 else (0.85 - 0.14 * max(0.0, -n.z)),
    ))

    # Neck pivot at (0, -0.17, 0.60) Blender = (0, 0.60, 0.17) Three.js
    neck_grp = bpy.data.objects.new("Neck", None)
    bpy.context.collection.objects.link(neck_grp)
    neck_grp.parent = body_grp
    neck_grp.location = (0.0, -0.17, 0.60)

    bm = bmesh.new()
    # S-curve neck in Neck local space -> ends at head center (0, -0.09, 0.45) Blender = (0, 0.45, 0.09) Three.js
    neck_pts = [
        (0.02, -0.04, 0.044),
        (0.055, 0.07, 0.036),
        (0.020, 0.19, 0.030),
        (-0.055, 0.31, 0.026),
        (-0.085, 0.41, 0.025),
        (-0.088, 0.45, 0.027),
    ]
    n_rings = []
    for yb, zb, r in neck_pts:
        ring = []
        for i in range(16):
            a = i * math.tau / 16
            ring.append(Vector((math.cos(a) * r * 0.90, yb + math.sin(a) * r * 1.05, zb)))
        n_rings.append(ring)
    loft_rings(bm, n_rings, closed_caps=True)
    neck_obj = create_mesh_obj("NeckMesh", bm, plumage_mat, parent=neck_grp)
    paint_vcol(neck_obj, lambda co, n: (0.95, 0.92, 0.85))

    # Head + occipital crest plumes
    bm = bmesh.new()
    head_profile = [
        (-0.038, 0.450, 0.028, 0.026), # back of skull
        (-0.070, 0.458, 0.040, 0.036), # crown
        (-0.112, 0.454, 0.034, 0.030), # forehead/lore
        (-0.145, 0.445, 0.020, 0.018), # beak base
    ]
    h_rings = []
    for yb, zb, rx, rz in head_profile:
        h_rings.append([Vector((math.cos(i * math.tau / 16) * rx, yb, zb + math.sin(i * math.tau / 16) * rz)) for i in range(16)])
    loft_rings(bm, h_rings, closed_caps=True)
    # 2 trailing crest plumes
    for side in (-1, 1):
        p_rings = []
        for t in (0.0, 0.35, 0.7, 1.0):
            w = 0.009 * (1.0 - t * 0.75)
            yb = -0.045 + t * 0.14
            zb = 0.476 + t * 0.012 - t * t * 0.038
            xb = side * (0.007 + t * 0.011)
            p_rings.append([
                Vector((xb - w, yb, zb)),
                Vector((xb, yb, zb + w * 0.4)),
                Vector((xb + w, yb, zb)),
                Vector((xb, yb, zb - w * 0.4)),
            ])
        loft_rings(bm, p_rings, closed_caps=True)
    head_obj = create_mesh_obj("HeadMesh", bm, plumage_mat, parent=neck_grp)
    paint_vcol(head_obj, lambda co, n: (0.97, 0.94, 0.88))

    # Tapered sharp golden-amber beak
    bm = bmesh.new()
    beak_pts = [
        (-0.140, 0.443, 0.018, 0.017),
        (-0.210, 0.439, 0.011, 0.011),
        (-0.295, 0.435, 0.005, 0.005),
        (-0.355, 0.432, 0.0015, 0.0015),
    ]
    b_rings = []
    for yb, zb, rx, rz in beak_pts:
        b_rings.append([Vector((math.cos(i * math.tau / 10) * rx, yb, zb + math.sin(i * math.tau / 10) * rz)) for i in range(10)])
    loft_rings(bm, b_rings, closed_caps=True)
    beak_obj = create_mesh_obj("Beak", bm, beak_mat, parent=neck_grp)
    paint_vcol(beak_obj, lambda co, n: (
        0.92 - 0.35 * max(0.0, (-co.y - 0.15) / 0.20),
        0.70 - 0.32 * max(0.0, (-co.y - 0.15) / 0.20),
        0.24 - 0.10 * max(0.0, (-co.y - 0.15) / 0.20),
    ))

    # Eyes
    for idx, sign in enumerate((-1, 1)):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.009)
        create_mesh_obj(f"Eye_{idx}", bm, eye_mat, parent=neck_grp, location=(sign * 0.031, -0.112, 0.464))

    # Folded wings & spread flight wings
    for side_name, sign in (("L", -1), ("R", 1)):
        # Folded wing tucked sleekly at flank
        bm = bmesh.new()
        fw_pts = [
            (-0.12, -0.01, 0.014, 0.036),
            (0.02, 0.010, 0.028, 0.062),
            (0.16, 0.005, 0.024, 0.052),
            (0.28, -0.035, 0.012, 0.026),
            (0.36, -0.060, 0.004, 0.009),
        ]
        f_rings = []
        for yb, zb, rx, rz in fw_pts:
            f_rings.append([Vector((sign * (math.cos(i * math.tau / 13) * rx * 0.55 + rx * 0.3), yb, zb + math.sin(i * math.tau / 13) * rz)) for i in range(13)])
        loft_rings(bm, f_rings, closed_caps=True)
        fw_obj = create_mesh_obj(f"Folded{side_name}", bm, plumage_mat, parent=body_grp, location=(sign * 0.105, 0.04, 0.53))
        paint_vcol(fw_obj, lambda co, n: (
            0.78 if co.y > 0.20 else 0.91,
            0.76 if co.y > 0.20 else 0.88,
            0.69 if co.y > 0.20 else 0.79,
        ))

        # Spread flight wing with sculpted camber & primary feather tips
        bm = bmesh.new()
        # Span along X (sign * 0..0.82), chord along Y (-0.12 leading edge to +0.28 trailing edge)
        span_steps = 8
        chord_steps = 4
        grid = []
        for si in range(span_steps + 1):
            u = si / span_steps
            x = sign * u * 0.82
            arch_z = math.sin(u * math.pi * 0.75) * 0.09 - u * u * 0.06
            lead_y = -0.10 + u * 0.07 + u * u * 0.08
            trail_y = 0.24 - u * 0.04 + (0.04 if (si >= 5 and si % 2 == 1) else 0.0)
            row = []
            for ci in range(chord_steps + 1):
                v = ci / chord_steps
                y = lead_y + (trail_y - lead_y) * v
                camber = math.sin(v * math.pi) * (0.032 * (1.0 - 0.6 * u))
                # Feather notch at trailing tips
                if ci == chord_steps and si >= 4:
                    y += 0.035 * ((si % 2) * 2 - 1) * (u - 0.3)
                row.append(bm.verts.new((x, y, arch_z + camber)))
            grid.append(row)
        for si in range(span_steps):
            for ci in range(chord_steps):
                v00, v10 = grid[si][ci], grid[si + 1][ci]
                v01, v11 = grid[si][ci + 1], grid[si + 1][ci + 1]
                if sign > 0:
                    bm.faces.new((v00, v10, v11, v01))
                else:
                    bm.faces.new((v00, v01, v11, v10))
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.012)
        sw_obj = create_mesh_obj(f"Wing{side_name}", bm, plumage_mat, parent=body_grp, location=(sign * 0.093, -0.10, 0.61))
        paint_vcol(sw_obj, lambda co, n: (
            0.78 if (abs(co.x) > 0.55 and co.y > 0.05) else 0.95,
            0.75 if (abs(co.x) > 0.55 and co.y > 0.05) else 0.92,
            0.69 if (abs(co.x) > 0.55 and co.y > 0.05) else 0.84,
        ))

        # Articulated wading leg pivoted at hip (sign*0.068, 0.01, 0.437) Blender
        leg_grp = bpy.data.objects.new(f"Leg{side_name}", None)
        bpy.context.collection.objects.link(leg_grp)
        leg_grp.parent = body_grp
        leg_grp.location = (sign * 0.068, 0.01, 0.437)
        bm = bmesh.new()
        leg_pts = [
            (0.0, 0.0, 0.022),        # hip
            (0.035, -0.20, 0.014),    # intertarsal joint (angled slightly back)
            (0.012, -0.425, 0.011),   # ankle
            (0.012, -0.437, 0.013),   # foot pad
        ]
        l_rings = []
        for yb, zb, r in leg_pts:
            l_rings.append([Vector((math.cos(i * math.tau / 8) * r, yb + math.sin(i * math.tau / 8) * r, zb)) for i in range(8)])
        loft_rings(bm, l_rings, closed_caps=True)
        # 3 forward toes + 1 rear hallux at z = -0.437
        for toe_angle, toe_len in ((-0.42, 0.065), (0.0, 0.082), (0.42, 0.065), (math.pi, 0.038)):
            tx = math.sin(toe_angle) * toe_len
            ty = -math.cos(toe_angle) * toe_len
            t_rings = [
                [Vector((math.cos(i * math.tau / 6) * 0.007, 0.012 + math.sin(i * math.tau / 6) * 0.005, -0.433)) for i in range(6)],
                [Vector((tx + math.cos(i * math.tau / 6) * 0.003, 0.012 + ty + math.sin(i * math.tau / 6) * 0.003, -0.436)) for i in range(6)],
            ]
            loft_rings(bm, t_rings, closed_caps=True)
        create_mesh_obj(f"LegMesh{side_name}", bm, leg_mat, parent=leg_grp)

    export_glb([root], "heron.glb", "EXPORT")


# ---------------------------------------------------------------------------
# 2. THREE FISH SPECIES (fish_gudgeon.glb, fish_carp.glb, fish_chub.glb)
# ---------------------------------------------------------------------------
def build_fish(out_name, length, depth, width, palette):
    clear_scene()
    skin_mat = make_mat("FishSkin", (1.0, 1.0, 1.0), roughness=0.24, metalness=0.16, use_vcol=True)
    fin_mat = make_mat("FishFin", (1.0, 1.0, 1.0), roughness=0.45, metalness=0.05, use_vcol=True)
    eye_mat = make_mat("FishEye", (0.04, 0.06, 0.08), roughness=0.20)

    root = bpy.data.objects.new("FishRoot", None)
    bpy.context.collection.objects.link(root)

    # Local convention: +X = nose, -X = tail, +Z (Blender) = +Y (Three.js) up
    hl = length * 0.5
    hd = depth * 0.5
    hw = width * 0.5

    # Body sections along X from tail peduncle (-0.42*L) to snout (+0.50*L)
    # (x_frac, w_frac, d_top_frac, d_bot_frac)
    sections = [
        (-0.42, 0.16, 0.24, 0.24),
        (-0.32, 0.34, 0.46, 0.42),
        (-0.16, 0.68, 0.78, 0.70),
        (0.02, 0.96, 1.00, 0.92),
        (0.18, 1.00, 0.94, 0.90),
        (0.32, 0.84, 0.74, 0.74),
        (0.42, 0.56, 0.48, 0.48),
        (0.48, 0.30, 0.25, 0.24),
        (0.51, 0.09, 0.09, 0.08),
    ]
    bm = bmesh.new()
    rings = []
    sides = 18
    for xf, wf, dtf, dbf in sections:
        x = xf * length
        ring = []
        for i in range(sides):
            a = i * math.tau / sides
            ca, sa = math.cos(a), math.sin(a)
            # ca = width (Blender Y), sa = height (Blender Z)
            dz = (dtf if sa >= 0 else dbf) * hd * sa
            dy = ca * hw * wf
            # Slight operculum ridge at x ~ 0.24*length
            if 0.20 <= xf <= 0.28:
                dy *= 1.06
            ring.append(Vector((x, dy, dz)))
        rings.append(ring)
    loft_rings(bm, rings, closed_caps=True)
    body_obj = create_mesh_obj("Body", bm, skin_mat, parent=root)

    back_c, flank_c, belly_c, stripe_c = palette

    def fish_skin_color(co, n):
        t_height = max(-1.0, min(1.0, co.z / max(1e-4, hd)))
        t_len = (co.x + hl) / max(1e-4, length)
        if t_height >= 0:
            u = min(1.0, t_height ** 0.85)
            c = [flank_c[i] * (1 - u) + back_c[i] * u for i in range(3)]
        else:
            u = min(1.0, (-t_height) ** 0.85)
            c = [flank_c[i] * (1 - u) + belly_c[i] * u for i in range(3)]
        # Optional dark lateral stripe
        if stripe_c and abs(co.z) < hd * 0.17 and 0.08 < t_len < 0.86:
            s = max(0.0, 1.0 - abs(co.z) / (hd * 0.17))
            c = [c[i] * (1 - s * 0.65) + stripe_c[i] * (s * 0.65) for i in range(3)]
        return c

    paint_vcol(body_obj, fish_skin_color)

    # Eyes
    for idx, side in enumerate((-1, 1)):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=depth * 0.095)
        create_mesh_obj(f"Eye_{idx}", bm, eye_mat, parent=root, location=(length * 0.37, side * hw * 0.56, depth * 0.12))

    # Dorsal, Pectoral, Pelvic, Anal fins (sculpted thin double-sided geometry)
    def add_fin_fan(bm_fin, pts_root, pts_tip, thickness=0.004):
        n = len(pts_root)
        r_verts = [bm_fin.verts.new(p) for p in pts_root]
        t_verts = [bm_fin.verts.new(p) for p in pts_tip]
        for i in range(n - 1):
            bm_fin.faces.new((r_verts[i], r_verts[i + 1], t_verts[i + 1], t_verts[i]))

    bm = bmesh.new()
    # Dorsal fin
    add_fin_fan(bm,
        [Vector((length * 0.10, 0, hd * 0.88)), Vector((0.0, 0, hd * 0.95)), Vector((-length * 0.14, 0, hd * 0.78))],
        [Vector((length * 0.04, 0, hd * 1.48)), Vector((-length * 0.07, 0, hd * 1.56)), Vector((-length * 0.18, 0, hd * 1.24))])
    # Anal fin
    add_fin_fan(bm,
        [Vector((-length * 0.16, 0, -hd * 0.62)), Vector((-length * 0.28, 0, -hd * 0.44))],
        [Vector((-length * 0.21, 0, -hd * 1.04)), Vector((-length * 0.32, 0, -hd * 0.82))])
    # Pectoral & pelvic fins
    for side in (-1, 1):
        add_fin_fan(bm,
            [Vector((length * 0.17, side * hw * 0.86, -hd * 0.24)), Vector((length * 0.12, side * hw * 0.84, -hd * 0.38))],
            [Vector((length * 0.02, side * (hw * 1.45 + 0.04), -hd * 0.52)), Vector((0.0, side * (hw * 1.28 + 0.02), -hd * 0.66))])
        add_fin_fan(bm,
            [Vector((-length * 0.02, side * hw * 0.65, -hd * 0.76)), Vector((-length * 0.08, side * hw * 0.58, -hd * 0.78))],
            [Vector((-length * 0.09, side * (hw * 0.95 + 0.02), -hd * 1.12)), Vector((-length * 0.14, side * (hw * 0.85 + 0.01), -hd * 1.06))])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.005)
    fins_obj = create_mesh_obj("Fins", bm, fin_mat, parent=root)
    paint_vcol(fins_obj, lambda co, n: (
        min(1.0, flank_c[0] * 0.72 + 0.18),
        min(1.0, flank_c[1] * 0.65 + 0.14),
        min(1.0, flank_c[2] * 0.55 + 0.10),
    ))

    # Separate Tail child pivoted at peduncle x = -length * 0.40
    tail_grp = bpy.data.objects.new("Tail", None)
    bpy.context.collection.objects.link(tail_grp)
    tail_grp.parent = root
    tail_grp.location = (-length * 0.40, 0, 0)

    bm = bmesh.new()
    tl = length * 0.27
    th = depth * 0.44
    add_fin_fan(bm,
        [Vector((0.02, 0, th * 0.48)), Vector((0.02, 0, 0.0)), Vector((0.02, 0, -th * 0.48))],
        [Vector((-tl, 0, th * 1.18)), Vector((-tl * 0.62, 0, 0.0)), Vector((-tl, 0, -th * 1.14))])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.006)
    tail_obj = create_mesh_obj("TailFin", bm, fin_mat, parent=tail_grp)
    paint_vcol(tail_obj, lambda co, n: (
        min(1.0, back_c[0] * 0.75 + 0.25),
        min(1.0, back_c[1] * 0.68 + 0.20),
        min(1.0, back_c[2] * 0.55 + 0.14),
    ))

    export_glb([root], out_name, "EXPORT")


# ---------------------------------------------------------------------------
# 3. DRAGONFLY & BUTTERFLY (dragonfly.glb, butterfly.glb)
# ---------------------------------------------------------------------------
def build_dragonfly():
    clear_scene()
    shell_mat = make_mat("DragonflyShell", (0.28, 0.54, 0.48), roughness=0.42, metalness=0.24,
                         emissive=(0.08, 0.24, 0.22), emissive_strength=0.45, use_vcol=True)
    wing_mat = make_mat("DragonflyWing", (0.90, 0.86, 0.76), roughness=0.22, alpha=0.62, use_vcol=True)

    root = bpy.data.objects.new("DragonflyRoot", None)
    bpy.context.collection.objects.link(root)

    # Three.js +Z forward = Blender -Y
    bm = bmesh.new()
    # Segmented slender abdomen (+Y back) -> thorax -> head (-Y front)
    segs = [
        (0.15, 0.0, 0.004),
        (0.11, 0.0, 0.006),
        (0.07, 0.002, 0.007),
        (0.03, 0.003, 0.0075),
        (-0.01, 0.005, 0.009),
        (-0.045, 0.007, 0.016), # sleek thorax
        (-0.070, 0.006, 0.013),
        (-0.085, 0.005, 0.013), # head neck
    ]
    rings = []
    for yb, zb, r in segs:
        rings.append([Vector((math.cos(i * math.tau / 10) * r, yb, zb + math.sin(i * math.tau / 10) * r)) for i in range(10)])
    loft_rings(bm, rings, closed_caps=True)
    body = create_mesh_obj("Body", bm, shell_mat, parent=root)
    paint_vcol(body, lambda co, n: (
        0.22 if co.y < -0.08 else (0.30 + 0.14 * math.sin(co.y * 90)),
        0.55 if co.y < -0.08 else (0.64 + 0.12 * math.sin(co.y * 90)),
        0.50 if co.y < -0.08 else 0.56,
    ))

    eye_mat = make_mat("DragonflyEye", (0.22, 0.55, 0.50), roughness=0.22)
    bm = bmesh.new()
    for side in (-1, 1):
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.013,
                                  matrix=Matrix.Translation((side * 0.011, -0.090, 0.006)))
    create_mesh_obj("CompoundEyes", bm, eye_mat, parent=root)

    # 4 delicate veined wings: WingFL, WingFR, WingBL, WingBR
    for row, (y_attach, w_len, w_chord, sweep) in enumerate(((-0.052, 0.175, 0.036, -0.02), (-0.032, 0.165, 0.042, 0.035))):
        for side_name, sign in (("L", -1), ("R", 1)):
            pivot = bpy.data.objects.new(f"Wing{'FB'[row]}{side_name}", None)
            bpy.context.collection.objects.link(pivot)
            pivot.parent = root
            pivot.location = (sign * 0.012, -y_attach, 0.008)  # wait: y_attach is already Blender Y
            pivot.location = (sign * 0.012, y_attach, 0.008)
            bm = bmesh.new()
            grid = []
            for si in range(7):
                u = si / 6.0
                x = sign * u * w_len
                c_w = w_chord * math.sin(max(0.12, u ** 0.55) * math.pi * 0.92)
                lead = u * sweep
                trail = lead + c_w
                row_v = [
                    bm.verts.new((x, lead, 0.002 * math.sin(u * math.pi))),
                    bm.verts.new((x, (lead + trail) * 0.5, 0.004 * math.sin(u * math.pi))),
                    bm.verts.new((x, trail, 0.001 * math.sin(u * math.pi))),
                ]
                grid.append(row_v)
            for si in range(6):
                for ci in range(2):
                    v00, v10 = grid[si][ci], grid[si + 1][ci]
                    v01, v11 = grid[si][ci + 1], grid[si + 1][ci + 1]
                    if sign > 0:
                        bm.faces.new((v00, v10, v11, v01))
                    else:
                        bm.faces.new((v00, v01, v11, v10))
            w_obj = create_mesh_obj(f"WingMesh_{row}_{side_name}", bm, wing_mat, parent=pivot)
            paint_vcol(w_obj, lambda co, n: (
                0.35 if abs(co.x) > 0.135 and co.y < 0.0 else 0.94,
                0.28 if abs(co.x) > 0.135 and co.y < 0.0 else 0.88,
                0.22 if abs(co.x) > 0.135 and co.y < 0.0 else 0.76,
            ))

    export_glb([root], "dragonfly.glb", "EXPORT")


def build_butterfly():
    clear_scene()
    body_mat = make_mat("ButterflyBody", (0.28, 0.19, 0.14), roughness=0.82)
    wing_mat = make_mat("ButterflyWing", (1.0, 1.0, 1.0), roughness=0.65,
                        emissive=(0.45, 0.25, 0.10), emissive_strength=0.22, use_vcol=True)

    root = bpy.data.objects.new("ButterflyRoot", None)
    bpy.context.collection.objects.link(root)

    bm = bmesh.new()
    segs = [(0.075, 0.004), (0.04, 0.009), (0.0, 0.011), (-0.032, 0.014), (-0.055, 0.011), (-0.068, 0.012)]
    rings = [[Vector((math.cos(i * math.tau / 8) * r, yb, math.sin(i * math.tau / 8) * r)) for i in range(8)] for yb, r in segs]
    loft_rings(bm, rings, closed_caps=True)
    # Antennae
    for side in (-1, 1):
        a_rings = [
            [Vector((side * 0.004 + math.cos(i * math.tau / 5) * 0.002, -0.068, 0.006 + math.sin(i * math.tau / 5) * 0.002)) for i in range(5)],
            [Vector((side * 0.022 + math.cos(i * math.tau / 5) * 0.003, -0.105, 0.028 + math.sin(i * math.tau / 5) * 0.003)) for i in range(5)],
        ]
        loft_rings(bm, a_rings, closed_caps=True)
    create_mesh_obj("Body", bm, body_mat, parent=root)

    # Sculpted Forewing + Hindwing fan per side
    outline = [
        (0.0, -0.055), (0.065, -0.135), (0.148, -0.130), (0.178, -0.075),
        (0.145, -0.015), (0.125, 0.015), (0.144, 0.068), (0.115, 0.112),
        (0.055, 0.115), (0.0, 0.052),
    ]
    for side_name, sign in (("L", -1), ("R", 1)):
        bm = bmesh.new()
        center = bm.verts.new((sign * 0.055, -0.015, 0.014))
        inner_v = [bm.verts.new((sign * x * 0.78, y * 0.78, 0.010 + 0.004 * math.sin(idx * 0.7))) for idx, (x, y) in enumerate(outline)]
        outer_v = [bm.verts.new((sign * x, y, 0.003)) for (x, y) in outline]
        n = len(outline)
        for i in range(n):
            inext = (i + 1) % n
            if sign > 0:
                bm.faces.new((center, inner_v[inext], inner_v[i]))
                bm.faces.new((inner_v[i], inner_v[inext], outer_v[inext], outer_v[i]))
            else:
                bm.faces.new((center, inner_v[i], inner_v[inext]))
                bm.faces.new((inner_v[i], outer_v[i], outer_v[inext], inner_v[inext]))
        w_obj = create_mesh_obj(f"Wing{side_name}", bm, wing_mat, parent=root)
        paint_vcol(w_obj, lambda co, n: (
            0.35 if math.hypot(co.x - sign * 0.055, co.y) > 0.10 else (0.98 if co.z > 0.012 else 0.88),
            0.22 if math.hypot(co.x - sign * 0.055, co.y) > 0.10 else (0.85 if co.z > 0.012 else 0.58),
            0.16 if math.hypot(co.x - sign * 0.055, co.y) > 0.10 else (0.52 if co.z > 0.012 else 0.28),
        ))

    export_glb([root], "butterfly.glb", "EXPORT")


# ---------------------------------------------------------------------------
# 4. FISHING ROD, TACKLE & DOCK PROPS
# ---------------------------------------------------------------------------
def build_fishing_assets():
    # A. Bamboo Fishing Rod: length 1.0 along +Z_blender (= +Y_three) so it scales cleanly
    clear_scene()
    bamboo_mat = make_mat("BambooRod", (0.76, 0.62, 0.36), roughness=0.78, use_vcol=True)
    grip_mat = make_mat("RattanGrip", (0.45, 0.32, 0.19), roughness=0.82)
    brass_mat = make_mat("BrassGuide", (0.78, 0.72, 0.56), roughness=0.30, metalness=0.75)

    root = bpy.data.objects.new("FishingRodRoot", None)
    bpy.context.collection.objects.link(root)

    bm = bmesh.new()
    nodes = [0.0, 0.15, 0.165, 0.32, 0.335, 0.50, 0.515, 0.68, 0.695, 0.84, 0.855, 1.0]
    rings = []
    for z in nodes:
        t = z
        r = 0.040 * (1.0 - t * 0.66)
        if abs((t * 6.0) % 1.0 - 0.95) < 0.08 or z in (0.15, 0.32, 0.50, 0.68, 0.84):
            r *= 1.14  # bamboo node ridge
        rings.append([Vector((math.cos(i * math.tau / 12) * r, math.sin(i * math.tau / 12) * r, z)) for i in range(12)])
    loft_rings(bm, rings, closed_caps=True)
    shaft = create_mesh_obj("BambooShaft", bm, bamboo_mat, parent=root)
    paint_vcol(shaft, lambda co, n: (
        0.65 if abs((co.z * 6.0) % 1.0 - 0.92) < 0.10 else 0.84,
        0.54 if abs((co.z * 6.0) % 1.0 - 0.92) < 0.10 else 0.72,
        0.32 if abs((co.z * 6.0) % 1.0 - 0.92) < 0.10 else 0.44,
    ))

    # Wrapped rattan grip (z = 0.02..0.19)
    bm = bmesh.new()
    g_rings = []
    for i in range(10):
        t = i / 9.0
        z = 0.015 + t * 0.175
        r = 0.056 + 0.005 * math.sin(t * math.pi * 12)
        g_rings.append([Vector((math.cos(k * math.tau / 12) * r, math.sin(k * math.tau / 12) * r, z)) for k in range(12)])
    loft_rings(bm, g_rings, closed_caps=True)
    create_mesh_obj("Grip", bm, grip_mat, parent=root)

    # Brass ferrule rings & line guides along -Y_blender (+Z_three)
    bm = bmesh.new()
    for at in (0.19, 0.42, 0.65, 0.83, 0.985):
        r_ring = 0.044 * (1.0 - at * 0.55)
        bmesh.ops.create_cone(bm, cap_ends=False, segments=12, radius1=r_ring, radius2=r_ring, depth=0.014,
                              matrix=Matrix.Translation((0, 0, at)))
        # Guide loop offset on -Y_blender (+Z_three)
        bmesh.ops.create_cone(bm, cap_ends=False, segments=10, radius1=0.018 * (1.0 - at * 0.4), radius2=0.018 * (1.0 - at * 0.4),
                              depth=0.006, matrix=Matrix.Translation((0, -0.048 * (1.0 - at * 0.3), at)) @ Matrix.Rotation(math.pi * 0.5, 4, "X"))
    create_mesh_obj("Guides", bm, brass_mat, parent=root)
    export_glb([root], "fishing_rod.glb", "EXPORT")

    # B. Carved Bobber (bobber.glb) & Lure (lure.glb)
    clear_scene()
    bobber_mat = make_mat("BobberPaint", (1.0, 1.0, 1.0), roughness=0.24, use_vcol=True)
    bm = bmesh.new()
    b_prof = [(-0.14, 0.006), (-0.09, 0.022), (-0.03, 0.058), (0.02, 0.068), (0.07, 0.054), (0.11, 0.024), (0.15, 0.008)]
    b_rings = [[Vector((math.cos(i * math.tau / 12) * r, math.sin(i * math.tau / 12) * r, z)) for i in range(12)] for z, r in b_prof]
    loft_rings(bm, b_rings, closed_caps=True)
    bob = create_mesh_obj("Bobber", bm, bobber_mat)
    paint_vcol(bob, lambda co, n: (
        (0.86, 0.34, 0.22) if co.z > 0.03 else ((0.94, 0.90, 0.78) if co.z > -0.02 else (0.36, 0.24, 0.16))
    ))
    export_glb([bob], "bobber.glb", "EXPORT")

    # C. Dock Props: Bamboo Fish Creel + Rustic Stool (dock_props.glb)
    clear_scene()
    creel_mat = make_mat("CreelBamboo", (0.68, 0.54, 0.34), roughness=0.82, use_vcol=True)
    wood_mat = make_mat("DockStoolWood", (0.48, 0.36, 0.26), roughness=0.85, use_vcol=True)

    grp = bpy.data.objects.new("DockProps", None)
    bpy.context.collection.objects.link(grp)

    # Woven bamboo creel (height ~0.36m, placed at local (0,0,0))
    bm = bmesh.new()
    c_prof = [(0.0, 0.11), (0.04, 0.15), (0.14, 0.18), (0.24, 0.15), (0.30, 0.11), (0.34, 0.13), (0.36, 0.12)]
    c_rings = [[Vector((math.cos(i * math.tau / 14) * r * (1.0 + 0.03 * math.sin(i * 7)),
                        math.sin(i * math.tau / 14) * r * 0.82, z)) for i in range(14)] for z, r in c_prof]
    loft_rings(bm, c_rings, closed_caps=True)
    creel = create_mesh_obj("FishCreel", bm, creel_mat, parent=grp, location=(0.0, 0.0, 0.0))
    paint_vcol(creel, lambda co, n: (
        0.58 + 0.16 * math.sin(co.z * 80) * math.cos(math.atan2(co.y, co.x) * 7),
        0.46 + 0.12 * math.sin(co.z * 80) * math.cos(math.atan2(co.y, co.x) * 7),
        0.28 + 0.08 * math.sin(co.z * 80),
    ))

    # Rustic wooden stool next to creel
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.46, 0.05, 0.32)) @ Matrix.Diagonal((0.36, 0.26, 0.04, 1)))
    for lx in (-0.13, 0.13):
        for ly in (-0.09, 0.09):
            bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.022, radius2=0.018, depth=0.31,
                                  matrix=Matrix.Translation((0.46 + lx, 0.05 + ly, 0.155)))
    stool = create_mesh_obj("AnglerStool", bm, wood_mat, parent=grp)
    paint_vcol(stool, lambda co, n: (0.55, 0.42, 0.30))
    export_glb([grp], "dock_props.glb", "EXPORT")


# ---------------------------------------------------------------------------
# 5. SCULPTED LOTUS FLOWER, BRACKET FUNGI & VIEWING SEAT ROCK
# ---------------------------------------------------------------------------
def build_nature_details():
    # A. Lotus Flower (lotus_flower.glb): radius ~1.0, bottom at z=0
    clear_scene()
    petal_mat = make_mat("LotusPetal", (1.0, 1.0, 1.0), roughness=0.78, use_vcol=True)
    bm = bmesh.new()
    for layer, (count, r_len, r_w, lift, cup) in enumerate((
        (9, 0.94, 0.25, 0.24, 0.14),
        (8, 0.78, 0.22, 0.44, 0.16),
        (7, 0.58, 0.18, 0.62, 0.16),
    )):
        for k in range(count):
            ang = k * math.tau / count + layer * 0.38
            ca, sa = math.cos(ang), math.sin(ang)
            grid = []
            for j in range(9):
                t = j / 8.0
                w = (math.sin(t ** 0.85 * math.pi) ** 0.65) * r_w
                dist = 0.08 + t * r_len
                z = 0.03 + (t * t) * lift
                row = []
                for s in (-1.0, -0.5, 0.0, 0.5, 1.0):
                    off = w * s
                    pz = z + (s * s) * w * 0.42 + (1 - abs(s)) * (-cup * t * (1 - t))
                    row.append(bm.verts.new((dist * ca - sa * off, dist * sa + ca * off, pz)))
                grid.append(row)
            for j in range(8):
                for s in range(4):
                    bm.faces.new((grid[j][s], grid[j + 1][s], grid[j + 1][s + 1], grid[j][s + 1]))
    # Golden seed pod receptacle
    pod = [
        [Vector((math.cos(i * math.tau / 16) * 0.08, math.sin(i * math.tau / 16) * 0.08, 0.05)) for i in range(16)],
        [Vector((math.cos(i * math.tau / 16) * 0.16, math.sin(i * math.tau / 16) * 0.16, 0.24)) for i in range(16)],
    ]
    loft_rings(bm, pod, closed_caps=True)
    lotus = create_mesh_obj("LotusFlower", bm, petal_mat)
    paint_vcol(lotus, lambda co, n: (
        (0.92, 0.72, 0.34) if math.hypot(co.x, co.y) < 0.18 and co.z < 0.26 else (
            0.86 + 0.13 * min(1.0, math.hypot(co.x, co.y)),
            0.58 + 0.32 * min(1.0, math.hypot(co.x, co.y)),
            0.55 + 0.35 * min(1.0, math.hypot(co.x, co.y)),
        )
    ))
    export_glb([lotus], "lotus_flower.glb", "EXPORT")

    # B. Bracket Fungi (bracket_fungi.glb)
    clear_scene()
    fungi_mat = make_mat("BracketFungi", (1.0, 1.0, 1.0), roughness=0.78, use_vcol=True)
    bm = bmesh.new()
    rings = []
    segs = 12
    for ri in range(6):
        rad = 0.08 + 0.92 * ri / 5.0
        row = []
        for i in range(segs + 1):
            a = (i / segs - 0.5) * math.pi * 1.15
            edge = rad * (1.0 + 0.07 * math.sin(a * 5 + 1.5))
            # Extend along -Y_blender (+Z_three), up in Z_blender (+Y_three)
            px = math.sin(a) * edge * 0.64
            py = -math.cos(a) * edge * 0.58 - 0.015
            pz = math.sin(rad * math.pi * 0.82) * 0.11 - 0.08 * edge * edge
            row.append(bm.verts.new((px, py, pz)))
        rings.append(row)
    for ri in range(5):
        for i in range(segs):
            bm.faces.new((rings[ri][i], rings[ri + 1][i], rings[ri + 1][i + 1], rings[ri][i + 1]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.025)
    fungi = create_mesh_obj("BracketFungi", bm, fungi_mat)
    palette = [(0.39, 0.32, 0.23), (0.53, 0.44, 0.33), (0.71, 0.57, 0.41), (0.62, 0.46, 0.34), (0.82, 0.68, 0.51), (0.90, 0.78, 0.62)]
    paint_vcol(fungi, lambda co, n: palette[min(5, int(min(1.0, math.hypot(co.x, co.y) * 1.4) * 5.9))])
    export_glb([fungi], "bracket_fungi.glb", "NONE")

    # C. Viewing Bench Rock (seat_rock.glb) for 观景石 (normalized ~[-1,1], flat weathered top)
    clear_scene()
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Flatten top for comfortable sitting, add stratified slate ledges on sides
        if z > 0.35:
            z = 0.35 + (z - 0.35) * 0.22
        strata = 0.06 * math.sin(z * 14.0 + x * 2.5) + 0.08 * math.cos(x * 3.1 + y * 2.7)
        v.co = Vector((x * (1.0 + strata), y * (1.0 + strata * 0.8), z + 0.03 * math.sin(x * 4.0)))
    seat_mat = make_mat("SeatRockSlate", (1.0, 1.0, 1.0), roughness=0.88, use_vcol=True)
    seat_obj = create_mesh_obj("SeatRock", bm, seat_mat)

    def contact_darkening(z):
        return 0.06 * min(1.0, max(0.0, (-z - 0.55) / 0.45))

    paint_vcol(seat_obj, lambda co, n: (
        0.78 + 0.14 * max(0.0, n.z) - contact_darkening(co.z),
        0.77 + 0.13 * max(0.0, n.z) - contact_darkening(co.z),
        0.70 + 0.08 * max(0.0, n.z) - contact_darkening(co.z),
    ))
    export_glb([seat_obj], "seat_rock.glb", "EXPORT")


if __name__ == "__main__":
    build_heron()
    build_fish("fish_gudgeon.glb", 0.46, 0.12, 0.085,
               ((0.26, 0.32, 0.24), (0.72, 0.78, 0.72), (0.84, 0.88, 0.84), (0.16, 0.22, 0.19)))
    build_fish("fish_carp.glb", 0.63, 0.26, 0.155,
               ((0.38, 0.31, 0.19), (0.79, 0.67, 0.38), (0.88, 0.82, 0.62), None))
    build_fish("fish_chub.glb", 0.57, 0.17, 0.115,
               ((0.23, 0.34, 0.33), (0.74, 0.80, 0.78), (0.88, 0.88, 0.84), (0.48, 0.54, 0.52)))
    build_dragonfly()
    build_butterfly()
    build_fishing_assets()
    build_nature_details()
    print("ALL CUSTOM BLENDER MODELS BUILT")
