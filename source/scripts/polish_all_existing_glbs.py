"""
source/scripts/polish_all_existing_glbs.py
One-click batch upgrader for EVERY .glb model in source/models/ (all 39+ overworld,
creature, resident, avatar, camp, garden & secret-realm models).

Classifies each asset automatically:
  - "organic": Catmull-Clark subdivision + smooth 2-ring curvature AO + UV unwrap
  - "architecture": 2-segment angle bevel + Weighted Normals + 2-ring AO + UV unwrap
  - "natural_scan": preserves original scan UVs/textures + 2-ring contact AO + WebP/Meshopt repack

Outputs an audit report to source/models/mesh-audit-report.json.

Run from repository root:
  blender --background --python source/scripts/polish_all_existing_glbs.py
"""

import json
import os
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from studio_mesh_polish import polish_mesh_object, export_polished_glb

MODELS_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "models"))

ORGANIC_PREFIXES = (
    "heron", "fish_", "dragonfly", "butterfly", "lotus_", "bracket_fungi",
    "resident_", "traveler_v2_", "realm_star_fish", "realm_lotus_bridge",
)
NATURAL_SCAN_PREFIXES = ("rock_", "fallen_log", "tree_stump", "seat_rock")


def classify_model(filename):
    stem = os.path.splitext(filename)[0].lower()
    if stem.startswith(ORGANIC_PREFIXES):
        return "organic"
    if stem.startswith(NATURAL_SCAN_PREFIXES):
        return "natural_scan"
    return "architecture"


def count_scene_tris():
    total = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            total += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    return total


def run_batch():
    if not os.path.isdir(MODELS_DIR):
        print(f"Models directory not found: {MODELS_DIR}")
        return

    glb_files = sorted(f for f in os.listdir(MODELS_DIR) if f.lower().endswith(".glb"))
    report = []

    for fname in glb_files:
        full_path = os.path.join(MODELS_DIR, fname)
        before_kb = round(os.path.getsize(full_path) / 1024, 1)
        profile = classify_model(fname)

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=full_path)
        before_tris = count_scene_tris()

        for obj in list(bpy.data.objects):
            if obj.type == "MESH":
                polish_mesh_object(obj, profile=profile)

        after_tris = count_scene_tris()
        export_polished_glb(full_path, webp_quality=86)
        after_kb = round(os.path.getsize(full_path) / 1024, 1)

        entry = {
            "file": fname,
            "profile": profile,
            "trisBefore": before_tris,
            "trisAfter": after_tris,
            "sizeBeforeKB": before_kb,
            "sizeAfterKB": after_kb,
        }
        report.append(entry)
        print(f"[StudioPolish] {fname} ({profile}): {before_tris}->{after_tris} tris, {before_kb}->{after_kb} KB")

    report_path = os.path.join(MODELS_DIR, "mesh-audit-report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump({"totalModels": len(report), "models": report}, f, indent=2, ensure_ascii=False)
    print(f"Completed polishing {len(report)} models. Audit saved to {report_path}")


if __name__ == "__main__":
    run_batch()
