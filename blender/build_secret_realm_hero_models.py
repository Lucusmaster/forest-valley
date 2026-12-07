"""
build_secret_realm_hero_models.py — Blender 5.4 Studio Hero Asset Generator
for Forest Valley's Water Curtain Secret Realm (沉星镜渊).

Generates 8 high-craft, beveled, curvature-AO-baked .glb hero models replacing primitive
cylinders, floating boxes, and spiky cones:
  1. sr_carved_pillar.glb          — 16-flute lotus-plinth ancient pillar with bronze collars & capital
  2. sr_echo_bell_arch.glb         — Curved-eave stone arch + ribbed ancient bronze resonance bell
  3. sr_tide_sluice_monolith.glb   — Stepped tide altar + carved jade-channel stele + bronze wheel
  4. sr_lotus_mirror_raft.glb      — Hexagonal timber/jade raft + 4 lantern posts + bronze astrolabe mirror
  5. sr_quartz_crystal_cluster.glb — 7-prism hexagonal quartz cluster in beveled basalt base
  6. sr_floating_ruin_platform.glb — Chamfered stone deck with carved cornice + rocky stalactite underside
  7. sr_cavern_rib_arch.glb        — Grand subterranean cavern stone rib arch + hanging stalactites
  8. sr_alcove_sanctuary.glb       — Arched jade-trimmed safe sanctuary shelter for East surge zones

Usage (Blender 5.4 headless):
  blender --background --python blender/build_secret_realm_hero_models.py -- --out source/models/secret-realm
"""

import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


def parse_out_dir():
    out_dir = "source/models/secret-realm"
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if "--out" in args and args.index("--out") + 1 < len(args):
            out_dir = args[args.index("--out") + 1]
    os.makedirs(out_dir, exist_ok=True)
    return os.path.abspath(out_dir)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, base_color, roughness=0.65, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = (*emission, 1.0)
    return mat


def add_bevel_and_smooth(obj, width=0.04, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = True


def bake_curvature_vertex_ao(obj):
    """Bakes clean geometric cavity/ridge AO into a 'Color' vertex color attribute for rich PBR depth."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    color_layer = bm.loops.layers.color.verify()
    for face in bm.faces:
        for loop in face.loops:
            v = loop.vert
            if len(v.link_edges) == 0:
                ao = 1.0
            else:
                concavity = 0.0
                for e in v.link_edges:
                    other = e.other_vert(v)
                    diff = (other.co - v.co).normalized()
                    concavity += diff.dot(v.normal)
                concavity /= len(v.link_edges)
                ao = max(0.42, min(1.0, 0.86 - concavity * 0.65))
            loop[color_layer] = (ao, ao, ao, 1.0)

    bm.to_mesh(mesh)
    bm.free()


def export_glb(filepath):
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            bake_curvature_vertex_ao(obj)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
    )
    print(f"[SecretRealmArt] Exported {filepath}")


def create_box(name, size, loc, mat, bevel=0.04, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_and_smooth(obj, width=bevel, segments=2)
    return obj


def create_cyl(name, r1, r2, depth, verts, loc, mat, bevel=0.03, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_and_smooth(obj, width=bevel, segments=2)
    return obj


# ---------------------------------------------------------------------------
# 1. Carved Fluted Lotus-Plinth Pillar
# ---------------------------------------------------------------------------
def build_carved_pillar(out_dir):
    reset_scene()
    stone = make_pbr_mat("BasaltStone", (0.21, 0.27, 0.31), roughness=0.74)
    bronze = make_pbr_mat("AgedBronze", (0.58, 0.44, 0.24), roughness=0.38, metallic=0.82)
    jade = make_pbr_mat("LuminousJade", (0.22, 0.82, 0.88), roughness=0.28, emission=(0.25, 0.9, 0.96), emission_strength=2.2)

    # Stepped octagonal lotus pedestal
    create_cyl("PlinthLow", 1.38, 1.32, 0.42, 8, (0, 0, 0.21), stone, bevel=0.05)
    create_cyl("PlinthLotus", 1.18, 0.96, 0.48, 16, (0, 0, 0.66), stone, bevel=0.03)
    create_cyl("CollarBase", 0.94, 0.94, 0.14, 24, (0, 0, 0.96), bronze, bevel=0.02)

    # 16-flute sculpted shaft
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.82, depth=7.2, location=(0, 0, 4.6))
    shaft = bpy.context.active_object
    shaft.name = "FlutedShaft"
    bm = bmesh.new()
    bm.from_mesh(shaft.data)
    for v in bm.verts:
        ang = math.atan2(v.co.y, v.co.x)
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.5:
            flute = 1.0 - 0.055 * (0.5 + 0.5 * math.cos(ang * 16.0))
            taper = 1.0 - ((v.co.z + 3.6) / 7.2) * 0.09
            v.co.x *= flute * taper
            v.co.y *= flute * taper
    bm.to_mesh(shaft.data)
    bm.free()
    shaft.data.materials.append(stone)
    for p in shaft.data.polygons:
        p.use_smooth = True

    # Mid bronze band + glowing jade rune ring
    create_cyl("MidBronzeBand", 0.84, 0.84, 0.22, 24, (0, 0, 4.6), bronze, bevel=0.02)
    create_cyl("MidJadeRune", 0.86, 0.86, 0.07, 24, (0, 0, 4.6), jade, bevel=0.0)

    # Flared Dougong-inspired Capital + Beveled Abacus
    create_cyl("CollarTop", 0.78, 0.78, 0.16, 24, (0, 0, 8.26), bronze, bevel=0.02)
    create_cyl("CapitalFlare", 0.80, 1.18, 0.55, 8, (0, 0, 8.62), stone, bevel=0.04)
    create_box("CapitalAbacus", (2.45, 2.45, 0.34), (0, 0, 9.06), stone, bevel=0.05)

    export_glb(os.path.join(out_dir, "sr_carved_pillar.glb"))


# ---------------------------------------------------------------------------
# 2. Ornate Stone Arch + Ribbed Ancient Bronze Echo Bell
# ---------------------------------------------------------------------------
def build_echo_bell_arch(out_dir):
    reset_scene()
    stone = make_pbr_mat("BasaltStone", (0.20, 0.26, 0.30), roughness=0.72)
    bronze = make_pbr_mat("BellBronze", (0.64, 0.49, 0.26), roughness=0.32, metallic=0.88)
    jade = make_pbr_mat("EchoJade", (0.20, 0.90, 0.72), roughness=0.25, emission=(0.2, 0.95, 0.75), emission_strength=2.6)

    for sx in (-2.4, 2.4):
        create_box(f"PierBase_{sx}", (1.35, 1.35, 0.65), (sx, 0, 0.325), stone, bevel=0.06)
        create_box(f"PierShaft_{sx}", (0.88, 0.88, 5.4), (sx, 0, 3.35), stone, bevel=0.05)
        create_box(f"PierCap_{sx}", (1.28, 1.28, 0.36), (sx, 0, 6.2), stone, bevel=0.05)

    # Tiered upturned stone lintel beam
    create_box("LintelLower", (6.6, 0.95, 0.48), (0, 0, 6.62), stone, bevel=0.05)
    create_box("LintelUpper", (7.4, 1.22, 0.38), (0, 0, 7.05), stone, bevel=0.06)
    for sx in (-3.65, 3.65):
        create_box(f"EaveTip_{sx}", (0.75, 1.24, 0.28), (sx, 0, 7.22), stone, bevel=0.04, rot=(0, -0.26 * (1 if sx > 0 else -1), 0))

    # Bronze suspension yoke + ribbed temple bell
    create_cyl("BellRod", 0.10, 0.10, 1.1, 12, (0, 0, 5.88), bronze, bevel=0.01)
    create_cyl("BellCrown", 0.55, 0.32, 0.48, 24, (0, 0, 5.22), bronze, bevel=0.03)
    create_cyl("BellBody", 0.92, 0.58, 1.65, 28, (0, 0, 4.22), bronze, bevel=0.04)
    create_cyl("BellLip", 1.06, 0.94, 0.26, 28, (0, 0, 3.32), bronze, bevel=0.03)
    create_cyl("BellRuneBand", 0.82, 0.78, 0.12, 28, (0, 0, 4.15), jade, bevel=0.0)

    export_glb(os.path.join(out_dir, "sr_echo_bell_arch.glb"))


# ---------------------------------------------------------------------------
# 3. Carved Tide Sluice Monolith
# ---------------------------------------------------------------------------
def build_tide_sluice_monolith(out_dir):
    reset_scene()
    stone = make_pbr_mat("BasaltStone", (0.20, 0.26, 0.31), roughness=0.72)
    bronze = make_pbr_mat("AgedBronze", (0.62, 0.46, 0.23), roughness=0.36, metallic=0.85)
    amber = make_pbr_mat("TideAmber", (0.98, 0.72, 0.22), roughness=0.22, emission=(1.0, 0.72, 0.2), emission_strength=3.0)

    create_cyl("AltarDais1", 2.1, 1.95, 0.32, 8, (0, 0, 0.16), stone, bevel=0.04)
    create_cyl("AltarDais2", 1.55, 1.42, 0.28, 8, (0, 0, 0.46), stone, bevel=0.04)
    create_box("SteleBody", (1.28, 0.56, 2.75), (0, 0, 1.96), stone, bevel=0.06)
    create_box("SteleCrown", (1.52, 0.68, 0.34), (0, 0, 3.48), stone, bevel=0.05)
    create_box("RuneChannel", (0.22, 0.60, 2.1), (0, 0, 1.96), amber, bevel=0.01)

    # Side bronze sluice control wheel
    create_cyl("WheelRim", 0.62, 0.62, 0.12, 20, (0, 0.38, 1.75), bronze, bevel=0.02, rot=(math.pi * 0.5, 0, 0))
    create_cyl("FloatingFinial", 0.28, 0.0, 0.65, 6, (0, 0, 4.18), amber, bevel=0.0)

    export_glb(os.path.join(out_dir, "sr_tide_sluice_monolith.glb"))


# ---------------------------------------------------------------------------
# 4. Ornate Lotus-Carved Elevator Mirror Raft
# ---------------------------------------------------------------------------
def build_lotus_mirror_raft(out_dir):
    reset_scene()
    wood = make_pbr_mat("WetWalnut", (0.26, 0.17, 0.11), roughness=0.45)
    bronze = make_pbr_mat("AstrolabeBronze", (0.68, 0.52, 0.26), roughness=0.30, metallic=0.88)
    mirror = make_pbr_mat("OpticalMirror", (0.94, 0.97, 1.0), roughness=0.04, metallic=0.96)
    glow = make_pbr_mat("LanternWarm", (1.0, 0.80, 0.42), roughness=0.25, emission=(1.0, 0.78, 0.38), emission_strength=3.2)

    # Hexagonal beveled hull deck
    create_cyl("RaftHullBase", 2.45, 2.15, 0.38, 6, (0, 0, 0.19), wood, bevel=0.06)
    create_cyl("RaftTrim", 2.52, 2.52, 0.10, 6, (0, 0, 0.36), bronze, bevel=0.02)

    # 4 corner lantern posts
    for ang_deg in (45, 135, 225, 315):
        rad = math.radians(ang_deg)
        px, py = math.cos(rad) * 1.95, math.sin(rad) * 1.95
        create_cyl(f"Post_{ang_deg}", 0.06, 0.05, 1.15, 8, (px, py, 0.92), wood, bevel=0.01)
        create_box(f"Lantern_{ang_deg}", (0.22, 0.22, 0.28), (px, py, 1.56), glow, bevel=0.02)

    # Central bronze astrolabe gimbal + octagonal optical mirror
    create_cyl("MirrorPedestal", 0.52, 0.38, 0.85, 8, (0, 0, 0.80), bronze, bevel=0.03)
    create_cyl("MirrorFrame", 0.92, 0.92, 0.14, 8, (0, 0, 1.95), bronze, bevel=0.02, rot=(math.pi * 0.5, 0, 0))
    create_cyl("MirrorGlass", 0.78, 0.78, 0.06, 8, (0, 0.04, 1.95), mirror, bevel=0.0, rot=(math.pi * 0.5, 0, 0))

    export_glb(os.path.join(out_dir, "sr_lotus_mirror_raft.glb"))


# ---------------------------------------------------------------------------
# 5. Multi-Faceted Hexagonal Luminous Crystal Cluster
# ---------------------------------------------------------------------------
def build_quartz_crystal_cluster(out_dir):
    reset_scene()
    rock = make_pbr_mat("BasaltBase", (0.16, 0.21, 0.25), roughness=0.82)
    crys = make_pbr_mat("LuminousQuartz", (0.48, 0.92, 1.0), roughness=0.14, metallic=0.08, emission=(0.35, 0.88, 1.0), emission_strength=2.8)

    create_cyl("RockBed", 1.15, 0.85, 0.38, 7, (0, 0, 0.18), rock, bevel=0.05)

    prisms = [
        ((0.0, 0.0, 0.95), 0.28, 1.85, (0.04, -0.05, 0.2)),
        ((0.42, 0.18, 0.72), 0.20, 1.35, (0.22, 0.28, 0.9)),
        ((-0.38, 0.24, 0.68), 0.19, 1.25, (-0.18, -0.32, 1.5)),
        ((0.15, -0.42, 0.58), 0.17, 1.05, (-0.34, 0.14, 2.2)),
        ((-0.32, -0.30, 0.52), 0.16, 0.95, (0.26, -0.25, 0.6)),
        ((0.56, -0.22, 0.44), 0.14, 0.78, (0.38, 0.34, 1.1)),
        ((-0.52, -0.02, 0.42), 0.13, 0.72, (-0.35, -0.28, 2.6)),
    ]
    for idx, (loc, rad, h, rot) in enumerate(prisms):
        # Hexagonal shaft + pointed pyramidal tip
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=rad, depth=h * 0.75, location=loc, rotation=rot)
        shaft = bpy.context.active_object
        shaft.name = f"QuartzShaft_{idx}"
        shaft.data.materials.append(crys)
        add_bevel_and_smooth(shaft, width=0.012, segments=1)

        tip_offset = Euler(rot).to_matrix() @ Vector((0, 0, h * 0.52))
        create_cyl(f"QuartzTip_{idx}", rad, 0.01, h * 0.32, 6, Vector(loc) + tip_offset, crys, bevel=0.005, rot=rot)

    export_glb(os.path.join(out_dir, "sr_quartz_crystal_cluster.glb"))


# ---------------------------------------------------------------------------
# 6. Carved Beveled Floating Ruin Platform (with Rocky Stalactite Underside!)
# ---------------------------------------------------------------------------
def build_floating_ruin_platform(out_dir):
    reset_scene()
    stone = make_pbr_mat("BasaltStone", (0.22, 0.28, 0.33), roughness=0.72)
    rock = make_pbr_mat("UndersideRock", (0.14, 0.19, 0.23), roughness=0.86)
    rune = make_pbr_mat("PlatformRune", (0.30, 0.88, 0.95), roughness=0.25, emission=(0.28, 0.90, 1.0), emission_strength=2.2)

    create_box("DeckTop", (4.4, 4.4, 0.36), (0, 0, 0.0), stone, bevel=0.06)
    create_box("DeckCornice", (4.65, 4.65, 0.14), (0, 0, -0.18), stone, bevel=0.03)
    create_box("RuneTrim", (4.52, 4.52, 0.07), (0, 0, -0.05), rune, bevel=0.0)

    # Tapered rocky underside so floating platforms never look like raw floating boxes!
    create_cyl("RockUnderMain", 0.35, 2.05, 1.65, 7, (0, 0, -1.05), rock, bevel=0.06)
    for sx, sy, h in ((-1.1, -0.9, 1.15), (1.15, 0.85, 1.05), (-0.85, 1.1, 0.95), (0.95, -1.05, 1.2)):
        create_cyl(f"RockSpike_{sx}_{sy}", 0.12, 0.62, h, 6, (sx, sy, -0.25 - h * 0.5), rock, bevel=0.03)

    export_glb(os.path.join(out_dir, "sr_floating_ruin_platform.glb"))


# ---------------------------------------------------------------------------
# 7. Grand Subterranean Cavern Rib Arch & Stalactites
# ---------------------------------------------------------------------------
def build_cavern_rib_arch(out_dir):
    reset_scene()
    rock = make_pbr_mat("CavernRock", (0.14, 0.19, 0.24), roughness=0.88)

    segments = 11
    radius = 12.0
    for i in range(segments):
        t = i / (segments - 1)
        ang = math.pi * (0.08 + t * 0.84)
        x = math.cos(ang) * radius
        z = math.sin(ang) * radius
        create_box(f"RibSeg_{i}", (2.8, 2.2, 1.8), (x, 0, z), rock, bevel=0.14, rot=(0, -(ang - math.pi * 0.5), 0))
        if 2 <= i <= segments - 3:
            stal_h = 1.6 + (i % 3) * 0.85
            create_cyl(f"Stalactite_{i}", 0.06, 0.42, stal_h, 6, (x * 0.92, (i % 2 - 0.5) * 0.8, z - stal_h * 0.55), rock, bevel=0.02)

    export_glb(os.path.join(out_dir, "sr_cavern_rib_arch.glb"))


# ---------------------------------------------------------------------------
# 8. Safe-Zone Jade Sanctuary Arch (East Surge Shelter)
# ---------------------------------------------------------------------------
def build_alcove_sanctuary(out_dir):
    reset_scene()
    stone = make_pbr_mat("BasaltStone", (0.21, 0.27, 0.32), roughness=0.72)
    jade = make_pbr_mat("SafeJade", (0.20, 0.92, 0.62), roughness=0.22, emission=(0.2, 0.95, 0.62), emission_strength=2.8)
    lantern = make_pbr_mat("WarmLantern", (1.0, 0.78, 0.36), roughness=0.24, emission=(1.0, 0.76, 0.34), emission_strength=3.5)

    create_cyl("SafePad", 2.3, 2.2, 0.22, 8, (0, 0, 0.11), stone, bevel=0.04)
    for sx in (-1.65, 1.65):
        create_box(f"AlcovePier_{sx}", (0.62, 0.62, 3.2), (sx, 0, 1.72), stone, bevel=0.05)
    create_box("AlcoveRoof", (4.3, 1.35, 0.45), (0, 0, 3.52), stone, bevel=0.06)
    create_box("SafeJadeTrim", (3.6, 0.18, 0.14), (0, 0.62, 3.22), jade, bevel=0.0)
    create_box("WarmSanctuaryLamp", (0.34, 0.34, 0.46), (0, 0, 2.92), lantern, bevel=0.03)

    export_glb(os.path.join(out_dir, "sr_alcove_sanctuary.glb"))


def main():
    out_dir = parse_out_dir()
    build_carved_pillar(out_dir)
    build_echo_bell_arch(out_dir)
    build_tide_sluice_monolith(out_dir)
    build_lotus_mirror_raft(out_dir)
    build_quartz_crystal_cluster(out_dir)
    build_floating_ruin_platform(out_dir)
    build_cavern_rib_arch(out_dir)
    build_alcove_sanctuary(out_dir)
    print(f"[SecretRealmArt] All 8 hero .glb assets generated in {out_dir}")


if __name__ == "__main__":
    main()
