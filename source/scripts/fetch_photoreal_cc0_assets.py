"""
source/scripts/fetch_photoreal_cc0_assets.py
Downloads real CC0 1.0 photogrammetry PBR textures (Albedo + Normal + Roughness + AO)
and 4 real forest/lake HDRI environment maps directly from the official Poly Haven API,
converts textures to 1K WebP, and packs AO/Roughness into GPU-friendly ORM maps.

Run locally from repository root (requires internet + Pillow):
  python source/scripts/fetch_photoreal_cc0_assets.py
"""

import json
import os
import urllib.request
from io import BytesIO

try:
    from PIL import Image
except ImportError:
    Image = None

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public"))
PBR_DIR = os.path.join(ROOT, "pbr")
HDRI_DIR = os.path.join(ROOT, "hdri")
os.makedirs(PBR_DIR, exist_ok=True)
os.makedirs(HDRI_DIR, exist_ok=True)

# Curated Poly Haven CC0 1.0 assets tailored for Forest Valley
HDRI_TARGETS = {
    "morning": "misty_pines",
    "day": "forest_slope",
    "dusk": "kloppenheim_06_puresky",
    "twilight": "dikhololo_night",
}

PBR_TARGETS = {
    "forest_ground": "forest_leaves_02",
    "gravel_trail": "gravel_embedded_concrete",
    "pine_bark": "bark_brown_02",
    "weathered_wood": "weathered_brown_planks",
    "mossy_slate": "mossy_rock",
    "temple_stone": "mossy_stone_wall",
}

USER_AGENT = "ForestValleyAssetPipeline/1.0 (+https://github.com/Lucusmaster/forest-valley)"


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_bytes(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.read()


def pick_url(files_obj, map_keys, res="1k"):
    for k in map_keys:
        node = files_obj.get(k)
        if not isinstance(node, dict):
            continue
        res_node = node.get(res) or node.get("2k")
        if not isinstance(res_node, dict):
            continue
        for fmt in ("jpg", "png", "exr", "hdr"):
            if fmt in res_node and "url" in res_node[fmt]:
                return res_node[fmt]["url"]
    return None


def save_webp(raw_bytes, out_path, max_size=1024, quality=84):
    if Image is None:
        with open(out_path, "wb") as f:
            f.write(raw_bytes)
        return
    im = Image.open(BytesIO(raw_bytes)).convert("RGB")
    if max(im.size) > max_size:
        im = im.resize((max_size, max_size), Image.Resampling.LANCZOS)
    im.save(out_path, "WEBP", quality=quality, method=6)


def pack_orm_webp(ao_bytes, rough_bytes, out_path, max_size=1024):
    if Image is None:
        return False
    rough = Image.open(BytesIO(rough_bytes)).convert("L")
    if max(rough.size) > max_size:
        rough = rough.resize((max_size, max_size), Image.Resampling.LANCZOS)
    if ao_bytes:
        ao = Image.open(BytesIO(ao_bytes)).convert("L").resize(rough.size, Image.Resampling.LANCZOS)
    else:
        ao = Image.new("L", rough.size, 255)
    metal = Image.new("L", rough.size, 0)
    orm = Image.merge("RGB", (ao, rough, metal))
    orm.save(out_path, "WEBP", quality=86, method=6)
    return True


def run():
    manifest = {"hdri": {}, "pbr": {}}

    print("=== Downloading 1K CC0 Forest HDRIs ===")
    for preset, slug in HDRI_TARGETS.items():
        try:
            meta = fetch_json(f"https://api.polyhaven.com/files/{slug}")
            hdr_url = meta.get("hdri", {}).get("1k", {}).get("hdr", {}).get("url")
            if not hdr_url:
                print(f"  [skip] {preset} ({slug}): no 1k hdr url")
                continue
            out = os.path.join(HDRI_DIR, f"{preset}.hdr")
            with open(out, "wb") as f:
                f.write(download_bytes(hdr_url))
            manifest["hdri"][preset] = f"./assets/hdri/{preset}.hdr"
            print(f"  [ok] {preset} <- {slug}")
        except Exception as exc:
            print(f"  [warn] {preset} ({slug}) failed: {exc}")

    print("=== Downloading 1K CC0 Photogrammetry PBR Sets ===")
    for name, slug in PBR_TARGETS.items():
        try:
            meta = fetch_json(f"https://api.polyhaven.com/files/{slug}")
            diff_url = pick_url(meta, ["Diffuse", "col", "albedo"])
            norm_url = pick_url(meta, ["nor_gl", "Normal"])
            rough_url = pick_url(meta, ["Rough", "roughness"])
            ao_url = pick_url(meta, ["AO", "ao"])
            if not (diff_url and norm_url and rough_url):
                print(f"  [skip] {name} ({slug}): missing required PBR maps")
                continue

            sub = os.path.join(PBR_DIR, name)
            os.makedirs(sub, exist_ok=True)
            save_webp(download_bytes(diff_url), os.path.join(sub, "albedo.webp"))
            save_webp(download_bytes(norm_url), os.path.join(sub, "normal.webp"), quality=90)
            ao_raw = download_bytes(ao_url) if ao_url else None
            pack_orm_webp(ao_raw, download_bytes(rough_url), os.path.join(sub, "orm.webp"))

            manifest["pbr"][name] = {
                "albedo": f"./assets/pbr/{name}/albedo.webp",
                "normal": f"./assets/pbr/{name}/normal.webp",
                "orm": f"./assets/pbr/{name}/orm.webp",
                "source": f"https://polyhaven.com/a/{slug}",
                "license": "CC0 1.0",
            }
            print(f"  [ok] {name} <- {slug}")
        except Exception as exc:
            print(f"  [warn] {name} ({slug}) failed: {exc}")

    manifest_path = os.path.join(PBR_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"Wrote manifest: {manifest_path}")


if __name__ == "__main__":
    run()
