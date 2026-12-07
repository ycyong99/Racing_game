"""
Fetch CC0 PBR texture sets and 3D nature models from Poly Haven for Stage 3.
Downloads raw source files into references/stage3/ (gitignored) and writes
references/stage3/manifest.json with exact titles, links and author credits.
"""

import json
import os
import sys
import urllib.request

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'references', 'stage3')
UA = 'ApexRacer-AssetPipeline/1.0 (https://github.com/ycyong99/Racing_game)'

# Prioritised Poly Haven slug candidates for each PBR surface slot
TEXTURE_SLOTS = {
    'asphalt': {
        'res': '2k',
        'candidates': ['asphalt_02', 'asphalt_04', 'clean_asphalt', 'asphalt_track', 'asphalt_01'],
        'keywords': ['asphalt'],
    },
    'gravel': {
        'res': '1k',
        'candidates': ['gravel_stones', 'gravel_ground_01', 'aerial_rocks_04', 'gravel_road', 'pebble_ground_01'],
        'keywords': ['gravel', 'pebble'],
    },
    'grass': {
        'res': '1k',
        'candidates': ['aerial_grass_rock', 'sparse_grass', 'grass_medium_01', 'leafy_grass', 'forrest_ground_01'],
        'keywords': ['grass'],
    },
    'dirt': {
        'res': '1k',
        'candidates': ['brown_mud_leaves_01', 'dirt', 'aerial_soil_rock_01', 'forest_ground_04', 'damp_soil'],
        'keywords': ['dirt', 'soil', 'mud'],
    },
    'alpine_rock': {
        'res': '2k',
        'candidates': ['rock_face_03', 'cliff_side', 'rock_04', 'aerial_rocks_02', 'dark_rock'],
        'keywords': ['rock_face', 'cliff', 'rock'],
    },
    'canyon_rock': {
        'res': '2k',
        'candidates': ['red_sandstone', 'sandstone_cracks', 'rock_boulder_dry', 'red_laterite_soil_stones'],
        'keywords': ['sandstone', 'red', 'boulder'],
    },
    'sand': {
        'res': '1k',
        'candidates': ['sandy_gravel_02', 'coast_sand_rocks_02', 'sand_01', 'red_laterite_soil_stones', 'arid_mud_01'],
        'keywords': ['sand', 'arid'],
    },
    'concrete': {
        'res': '1k',
        'candidates': ['worn_concrete', 'concrete_layers_02', 'concrete_floor_worn_001', 'concrete_wall_006'],
        'keywords': ['concrete'],
    },
    'bark': {
        'res': '1k',
        'candidates': ['bark_brown_02', 'pine_bark', 'bark_willow_02', 'tree_bark_01', 'bark_01'],
        'keywords': ['bark'],
    },
}

MODEL_SLOTS = {
    'tree': {
        'candidates': ['pine_sapling_medium', 'pine_tree_01', 'tree_small_02', 'island_tree_01', 'jacaranda_tree'],
        'keywords': ['pine', 'tree', 'sapling'],
    },
    'shrub': {
        'candidates': ['shrub_01', 'shrub_02', 'shrub_03', 'fern_02', 'weed_plant_02'],
        'keywords': ['shrub', 'bush', 'fern'],
    },
    'grass_clump': {
        'candidates': ['grass_medium_01', 'grass_medium_02', 'dandelion_01', 'nettle_plant'],
        'keywords': ['grass', 'weed', 'plant'],
    },
    'boulder': {
        'candidates': ['namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_01', 'rock_moss_set_01', 'coastal_rock_01'],
        'keywords': ['boulder', 'rock'],
    },
}


def get_json(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode('utf-8'))


def download_file(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 1024:
        print(f'  [cached] {os.path.relpath(dest, OUT_DIR)} ({os.path.getsize(dest)//1024} KB)')
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    with open(dest, 'wb') as f:
        f.write(data)
    print(f'  [fetched] {os.path.relpath(dest, OUT_DIR)} ({len(data)//1024} KB)')


def pick_asset(catalog, candidates, keywords, used):
    for slug in candidates:
        if slug in catalog and slug not in used:
            return slug
    # Fallback: score by keyword match in slug or categories/tags
    best_slug, best_score = None, 0
    for slug, meta in catalog.items():
        if slug in used:
            continue
        hay = (slug + ' ' + ' '.join(meta.get('categories', [])) + ' ' + ' '.join(meta.get('tags', []))).lower()
        score = sum(3 if kw in slug.lower() else (1 if kw in hay else 0) for kw in keywords)
        if score > best_score:
            best_slug, best_score = slug, score
    return best_slug


def fetch_texture_slot(slot, cfg, catalog, used):
    slug = pick_asset(catalog, cfg['candidates'], cfg['keywords'], used)
    if not slug:
        raise RuntimeError(f'No Poly Haven texture found for {slot}')
    used.add(slug)
    info = get_json(f'https://api.polyhaven.com/info/{slug}')
    files = get_json(f'https://api.polyhaven.com/files/{slug}')
    print(f'[texture:{slot}] -> {slug} ("{info.get("name")}")')

    res = cfg['res']
    slot_dir = os.path.join(OUT_DIR, 'textures', slot)
    downloaded = {}

    # Map types we want: diffuse, normal GL, ARM (or fallback Rough)
    map_choices = {
        'diff': ['Diffuse', 'col_1', 'col_01', 'Color'],
        'nor':  ['nor_gl', 'Normal'],
        'arm':  ['arm', 'Rough'],
    }
    for key, type_names in map_choices.items():
        entry = None
        chosen_type = None
        for tname in type_names:
            if tname in files:
                res_dict = files[tname].get(res) or files[tname].get('1k') or files[tname].get('2k')
                if res_dict:
                    entry = res_dict.get('jpg') or res_dict.get('png')
                    if entry:
                        chosen_type = tname
                        break
        if not entry:
            print(f'  WARNING: missing {key} map for {slug} (available: {list(files.keys())})')
            continue
        url = entry['url']
        ext = os.path.splitext(url.split('?')[0])[1] or '.jpg'
        dest = os.path.join(slot_dir, f'{key}{ext}')
        download_file(url, dest)
        downloaded[key] = {'path': dest, 'source_type': chosen_type}

    return {
        'slot': slot,
        'slug': slug,
        'name': info.get('name', slug),
        'authors': list(info.get('authors', {}).keys()),
        'url': f'https://polyhaven.com/a/{slug}',
        'res': res,
        'maps': downloaded,
    }


def fetch_model_slot(slot, cfg, catalog, used):
    slug = pick_asset(catalog, cfg['candidates'], cfg['keywords'], used)
    if not slug:
        print(f'[model:{slot}] No match found in Poly Haven models catalog')
        return None
    used.add(slug)
    info = get_json(f'https://api.polyhaven.com/info/{slug}')
    files = get_json(f'https://api.polyhaven.com/files/{slug}')
    print(f'[model:{slot}] -> {slug} ("{info.get("name")}")')

    if 'gltf' not in files:
        print(f'  WARNING: no gltf export for {slug}')
        return None
    res_dict = files['gltf'].get('1k') or files['gltf'].get('2k')
    if not res_dict or 'gltf' not in res_dict:
        print(f'  WARNING: no 1k/2k gltf entry for {slug}')
        return None

    gltf_entry = res_dict['gltf']
    slot_dir = os.path.join(OUT_DIR, 'models', slot)
    gltf_path = os.path.join(slot_dir, f'{slug}.gltf')
    download_file(gltf_entry['url'], gltf_path)

    for rel_path, inc_info in gltf_entry.get('include', {}).items():
        inc_dest = os.path.join(slot_dir, rel_path)
        download_file(inc_info['url'], inc_dest)

    return {
        'slot': slot,
        'slug': slug,
        'name': info.get('name', slug),
        'authors': list(info.get('authors', {}).keys()),
        'url': f'https://polyhaven.com/a/{slug}',
        'gltf': gltf_path,
    }


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print('Querying Poly Haven catalogs...')
    tex_catalog = get_json('https://api.polyhaven.com/assets?t=textures')
    mod_catalog = get_json('https://api.polyhaven.com/assets?t=models')
    print(f'Catalogs loaded: {len(tex_catalog)} textures, {len(mod_catalog)} models')

    manifest = {'textures': {}, 'models': {}}
    used_tex = set()
    for slot, cfg in TEXTURE_SLOTS.items():
        manifest['textures'][slot] = fetch_texture_slot(slot, cfg, tex_catalog, used_tex)

    used_mod = set()
    for slot, cfg in MODEL_SLOTS.items():
        res = fetch_model_slot(slot, cfg, mod_catalog, used_mod)
        if res:
            manifest['models'][slot] = res

    manifest_path = os.path.join(OUT_DIR, 'manifest.json')
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2)
    print(f'\nSaved manifest to {manifest_path}')


if __name__ == '__main__':
    main()
