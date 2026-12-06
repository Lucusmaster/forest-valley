"""
source/scripts/run_all_model_upgrades.py
One-click Master Blender 5.4 Orchestrator for Forest Valley.
Runs in exact order:
  1. build_traveler_avatar_v2.py  -> 3 hero avatar GLBs (watertight cowl hood + pleated cloak + pagoda lantern)
  2. build_secret_realm_models.py -> 10 hero Secret Realm GLBs (tower, mirrors, lotus bridge, astrolabe, etc.)
  3. build_overworld_hero_models.py -> 6 hero Overworld GLBs (turtle, fox, stump, campfire, stone lantern, bridge post)
  4. polish_all_existing_glbs.py  -> Batch Catmull-Clark subsurf / 2-segment bevel / weighted normals / 2-ring AO / Meshopt
                                     across EVERY .glb in source/models/ and writes mesh-audit-report.json.

Run from repository root:
  blender --background --python source/scripts/run_all_model_upgrades.py
"""

import os
import runpy
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

PIPELINE_STEPS = [
    ("1/4 主角 V2 精雕模型 (3 件)", "build_traveler_avatar_v2.py"),
    ("2/4 水帘秘境英雄模型 (10 件)", "build_secret_realm_models.py"),
    ("3/4 大世界居民与营地园林模型 (6 件)", "build_overworld_hero_models.py"),
    ("4/4 全仓库所有 GLB 工业级细分/倒角/AO 批量抛光", "polish_all_existing_glbs.py"),
]


def main():
    print("============================================================")
    print("  Forest Valley · 全量建模生成与工业级抛光总控流水线启动")
    print("============================================================")
    for label, script_name in PIPELINE_STEPS:
        script_path = os.path.join(SCRIPT_DIR, script_name)
        if not os.path.exists(script_path):
            raise FileNotFoundError(f"Missing pipeline script: {script_path}")
        print(f"\n>>> [{label}] Running {script_name} ...")
        runpy.run_path(script_path, run_name="__main__")
    print("\n============================================================")
    print("  全部模型生成与批量抛光完成！详见 source/models/mesh-audit-report.json")
    print("============================================================")


if __name__ == "__main__":
    main()
