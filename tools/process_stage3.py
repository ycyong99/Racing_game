"""
Apex Racer - Stage 3 Asset Pipeline (run headless in Blender 5.x):

  blender -b --factory-startup -P tools/process_stage3.py

Converts the Poly Haven CC0 textures and 3D nature scans in references/stage3/
into game-ready WebP texture sets (assets/textures/) and Draco-compressed,
instancing-ready GLB models (assets/scenery/) in two LOD tiers:
  - Desktop (hi): 1024-1536px WebP PBR maps, detailed foliage & rock meshes
  - Phone   (lo): 512px WebP PBR maps, low-triangle foliage & rock meshes
"""

import json
import math
import os
import random
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF_DIR = os.path.join(ROOT, 'references', 'stage3')
TEX_OUT = os.path.join(ROOT, 'assets', 'textures')
SCN_OUT = os.path.join(ROOT, 'assets', 'scenery')

HERO_SLOTS = {'asphalt', 'alpine_rock', 'canyon_rock'}
SKIP_STANDALONE_SLOTS = {'bark'}  # bark is embedded directly into pine_tree.glb


def log(*a):
    print('[process_stage3]', *a, flush=True)


def save_webp(img, out_path, size, quality=84, is_data=False):
    """Downsample a Blender image cleanly into a fresh size x size image and write WebP."""
    work = img.copy()
    w, h = work.size
    if (w, h) != (size, size):
        work.scale(size, size)
    px = np.empty(size * size * 4, dtype=np.float32)
    work.pixels.foreach_get(px)
    bpy.data.images.remove(work)

    fresh = bpy.data.images.new('webp_out', size, size, alpha=False, float_buffer=False)
    fresh.colorspace_settings.name = 'Non-Color' if is_data else 'sRGB'
    fresh.pixels.foreach_set(px)

    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Standard'
    s = scene.render.image_settings
    s.file_format = 'WEBP'
    s.quality = quality
    s.color_mode = 'RGB'

    fresh.save_render(filepath=out_path, scene=scene)
    bpy.data.images.remove(fresh)


def process_textures(manifest):
    os.makedirs(TEX_OUT, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    for slot, meta in manifest['textures'].items():
        if slot in SKIP_STANDALONE_SLOTS:
            continue
        hi_size = 1536 if slot in HERO_SLOTS else 1024
        lo_size = 512
        for map_key, map_info in meta['maps'].items():
            src_path = map_info['path']
            img = bpy.data.images.load(src_path)
            is_data = (map_key != 'diff')

            # If source was single-channel Rough instead of ARM, pack R=1, G=rough, B=0
            if map_key == 'arm' and map_info.get('source_type') == 'Rough':
                w, h = img.size
                px = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                px = px.reshape(-1, 4)
                rough = px[:, 0].copy()
                px[:, 0] = 1.0
                px[:, 1] = rough
                px[:, 2] = 0.0
                px[:, 3] = 1.0
                img.pixels.foreach_set(px.ravel())
                img.update()

            hi_out = os.path.join(TEX_OUT, f'{slot}_{map_key}.webp')
            lo_out = os.path.join(TEX_OUT, f'{slot}_{map_key}_lo.webp')
            save_webp(img, hi_out, hi_size, quality=85, is_data=is_data)
            save_webp(img, lo_out, lo_size, quality=78, is_data=is_data)
            bpy.data.images.remove(img)
            log(f'texture {slot}_{map_key}: hi={os.path.getsize(hi_out)//1024}KB ({hi_size}px), lo={os.path.getsize(lo_out)//1024}KB ({lo_size}px)')


def select_only(objs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def decimate_obj(obj, target_tris):
    cur = tri_count(obj)
    if cur <= target_tris:
        return
    ratio = max(0.005, min(0.99, target_tris / cur))
    select_only([obj])
    mod = obj.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)


def resize_packed_images(max_size, force_rgba_names=()):
    for img in list(bpy.data.images):
        w, h = img.size
        if w == 0:
            continue
        if max(w, h) > max_size:
            s = max_size / max(w, h)
            img.scale(max(1, int(w * s)), max(1, int(h * s)))
            w, h = img.size
        need_rgba = any(k in img.name for k in force_rgba_names)
        if img.is_float or img.depth not in (24, 32) or need_rgba:
            px = np.empty(w * h * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            new = bpy.data.images.new(img.name + '_pack', w, h, alpha=True, float_buffer=False)
            new.colorspace_settings.name = img.colorspace_settings.name
            new.pixels.foreach_set(px)
            new.pack()
            img.user_remap(new)
            bpy.data.images.remove(img)
        elif not img.packed_file:
            img.pack()


def export_glb(out_path, quality=84):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_image_format='WEBP',
        export_image_quality=quality,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=7,
        export_draco_position_quantization=13,
        export_draco_normal_quantization=9,
        export_draco_texcoord_quantization=11,
    )
    log('wrote', os.path.relpath(out_path, ROOT), os.path.getsize(out_path) // 1024, 'KB')


def build_boulder(manifest):
    src = manifest['models']['boulder']['gltf']
    for lod, budget, tex_max in [('hi', 1100, 1024), ('lo', 220, 512)]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src)
        meshes = [o for o in bpy.data.objects if o.type == 'MESH']
        select_only(meshes)
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for o in [o for o in bpy.data.objects if o.type != 'MESH']:
            bpy.data.objects.remove(o, do_unlink=True)
        if len(meshes) > 1:
            select_only(meshes, meshes[0])
            bpy.ops.object.join()
        rock = bpy.context.view_layer.objects.active
        rock.name = rock.data.name = 'boulder'
        decimate_obj(rock, budget)

        # Centre horizontally, embed base slightly (-0.08m) so boulders sit firmly on slopes
        pts = np.array([tuple(v.co) for v in rock.data.vertices])
        mn, mx = pts.min(axis=0), pts.max(axis=0)
        cx, cy = (mn[0] + mx[0]) * 0.5, (mn[1] + mx[1]) * 0.5
        shift = Vector((-cx, -cy, -mn[2] - 0.08))
        rock.data.transform(Matrix.Translation(shift))
        rock.data.update()

        resize_packed_images(tex_max)
        suffix = '' if lod == 'hi' else '_lo'
        export_glb(os.path.join(SCN_OUT, f'boulder{suffix}.glb'))


def build_grass_clump(manifest):
    src = manifest['models']['grass_clump']['gltf']
    for lod, tex_max in [('hi', 512), ('lo', 256)]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src)
        meshes = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}

        # Pick lightweight tall/small tufts and arrange a lush 3D roadside clump
        pick_names = [n for n in meshes if any(k in n for k in ('tall_a', 'tall_b', 'tall_c'))]
        if not pick_names:
            pick_names = sorted(meshes.keys(), key=lambda n: len(meshes[n].data.polygons))[:3]

        chosen = []
        rng = random.Random(42)
        placements = (
            [(0.0, 0.0, 0.0, 1.35), (0.14, 0.11, 2.1, 1.25), (-0.13, 0.09, 4.2, 1.3), (0.04, -0.14, 1.1, 1.15)]
            if lod == 'hi' else
            [(0.0, 0.0, 0.0, 1.4), (0.10, 0.08, 2.2, 1.25)]
        )
        for idx, (ox, oy, rotz, sc) in enumerate(placements):
            src_obj = meshes[pick_names[idx % len(pick_names)]]
            dup = src_obj.copy()
            dup.data = src_obj.data.copy()
            bpy.context.scene.collection.objects.link(dup)
            dup.parent = None
            dup.matrix_world = Matrix.Identity(4)
            # Center dup at its own XY centroid & base Z=0
            pts = np.array([tuple(v.co) for v in dup.data.vertices])
            cx, cy, minz = pts[:, 0].mean(), pts[:, 1].mean(), pts[:, 2].min()
            M = (
                Matrix.Translation((ox, oy, -0.02))
                @ Matrix.Rotation(rotz, 4, 'Z')
                @ Matrix.Scale(sc, 4)
                @ Matrix.Translation((-cx, -cy, -minz))
            )
            dup.data.transform(M)
            dup.data.update()
            chosen.append(dup)

        for o in list(bpy.data.objects):
            if o not in chosen:
                bpy.data.objects.remove(o, do_unlink=True)

        select_only(chosen, chosen[0])
        bpy.ops.object.join()
        clump = bpy.context.view_layer.objects.active
        clump.name = clump.data.name = 'grass_clump'
        decimate_obj(clump, 260 if lod == 'hi' else 72)

        # Reconstruct alpha channel from black background in grass_medium_01_diff
        for img in bpy.data.images:
            if 'diff' in img.name.lower():
                w, h = img.size
                px = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                px = px.reshape(-1, 4)
                lum = px[:, :3].max(axis=1)
                alpha = np.clip((lum - 0.018) / 0.035, 0.0, 1.0)
                # Boost edge bleed colour slightly so dark texels don't halo
                mask = (alpha > 0.01) & (alpha < 0.95)
                px[mask, :3] = np.clip(px[mask, :3] / np.maximum(alpha[mask, None], 0.25), 0.0, 1.0)
                px[:, 3] = alpha
                img.pixels.foreach_set(px.ravel())
                img.update()
                img.name = 'grass_rgba_diff'

        # Set material to MASK alphaCutoff=0.42 and connect alpha socket
        for mat in bpy.data.materials:
            mat.blend_method = 'CLIP' if hasattr(mat, 'blend_method') else getattr(mat, 'surface_render_method', 'DITHERED')
            if hasattr(mat, 'alpha_threshold'):
                mat.alpha_threshold = 0.42
            if mat.node_tree:
                bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                tex_node = next((n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'rgba' in n.image.name), None)
                if bsdf and tex_node and 'Alpha' in bsdf.inputs:
                    mat.node_tree.links.new(tex_node.outputs['Alpha'], bsdf.inputs['Alpha'])

        resize_packed_images(tex_max, force_rgba_names=('rgba',))
        suffix = '' if lod == 'hi' else '_lo'
        export_glb(os.path.join(SCN_OUT, f'grass_clump{suffix}.glb'))


def build_shrub(manifest):
    src = manifest['models']['shrub']['gltf']
    for lod, budget, tex_max in [('hi', 720, 512), ('lo', 150, 256)]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src)
        meshes = [o for o in bpy.data.objects if o.type == 'MESH']
        select_only(meshes)
        bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for o in [o for o in bpy.data.objects if o.type != 'MESH']:
            bpy.data.objects.remove(o, do_unlink=True)
        src_obj = meshes[0]

        # Extract the clean specimen in world X [-0.62, -0.18] (a ~4,700-vert shrub)
        bm = bmesh.new()
        bm.from_mesh(src_obj.data)
        to_del = [v for v in bm.verts if not (-0.64 <= v.co.x <= -0.16)]
        bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        bm.to_mesh(src_obj.data)
        bm.free()
        src_obj.data.update()

        pts = np.array([tuple(v.co) for v in src_obj.data.vertices])
        cx, cy, minz = pts[:, 0].mean(), pts[:, 1].mean(), pts[:, 2].min()
        src_obj.data.transform(Matrix.Translation((-cx, -cy, -minz - 0.02)))
        src_obj.data.update()

        # Cross-layer 3 rotated sprigs to form a full, volumetric 3D roadside bush (~1.1m wide)
        sprigs = [src_obj]
        angles = [2.09, 4.18] if lod == 'hi' else [1.57]
        for ang in angles:
            dup = src_obj.copy()
            dup.data = src_obj.data.copy()
            bpy.context.scene.collection.objects.link(dup)
            dup.data.transform(Matrix.Rotation(ang, 4, 'Z') @ Matrix.Scale(0.94, 4))
            dup.data.update()
            sprigs.append(dup)

        select_only(sprigs, sprigs[0])
        bpy.ops.object.join()
        bush = bpy.context.view_layer.objects.active
        bush.name = bush.data.name = 'shrub'
        # Scale up to ~1.1m bush height/spread
        bush.data.transform(Matrix.Scale(2.4, 4))
        bush.data.update()
        decimate_obj(bush, budget)

        resize_packed_images(tex_max)
        suffix = '' if lod == 'hi' else '_lo'
        export_glb(os.path.join(SCN_OUT, f'shrub{suffix}.glb'))


def synthesize_pine_bough_textures(twig_diff_path, size=512):
    """
    Generate a botanical RGBA pine-bough needle sprig texture + tangent normal map,
    sampling natural conifer needle & twig colours directly from Poly Haven's
    pine_sapling_medium_twig scan.
    """
    src = bpy.data.images.load(twig_diff_path)
    sw, sh = src.size
    spx = np.empty(sw * sh * 4, dtype=np.float32)
    src.pixels.foreach_get(spx)
    spx = spx.reshape(-1, 4)[:, :3]
    bpy.data.images.remove(src)

    # Sample representative conifer dark/mid/tip needle green and woody twig brown
    green_score = spx[:, 1] - 0.5 * (spx[:, 0] + spx[:, 2])
    greens = spx[green_score > np.percentile(green_score, 75)]
    if len(greens) > 10:
        base_green = np.clip(np.median(greens, axis=0) * np.array([0.85, 0.95, 0.80]), 0.03, 0.35)
    else:
        base_green = np.array([0.07, 0.17, 0.08], dtype=np.float32)
    dark_green = base_green * np.array([0.55, 0.62, 0.58])
    tip_green = np.clip(base_green * np.array([1.35, 1.42, 1.15]), 0.05, 0.48)
    wood_col = np.array([0.16, 0.10, 0.06], dtype=np.float32)

    H = W = size
    rgba = np.zeros((H, W, 4), dtype=np.float32)
    height_map = np.zeros((H, W), dtype=np.float32)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / W          # 0..1 across width (0.5 = central stem)
    v = yy / H          # 0..1 from branch attachment (0) to bough tip (1)

    rng = np.random.default_rng(2026)

    def draw_segment(x0, y0, x1, y1, r0, r1, col0, col1, h_val):
        dx, dy = x1 - x0, y1 - y0
        seg_len_sq = dx * dx + dy * dy + 1e-8
        pad = max(r0, r1) + 0.006
        c0 = max(0, int((min(x0, x1) - pad) * W))
        c1 = min(W, int((max(x0, x1) + pad) * W) + 1)
        r_min = max(0, int((min(y0, y1) - pad) * H))
        r_max = min(H, int((max(y0, y1) + pad) * H) + 1)
        if c0 >= c1 or r_min >= r_max:
            return
        ux = u[r_min:r_max, c0:c1]
        vy = v[r_min:r_max, c0:c1]
        t = np.clip(((ux - x0) * dx + (vy - y0) * dy) / seg_len_sq, 0.0, 1.0)
        px_x = x0 + t * dx
        px_y = y0 + t * dy
        dist = np.sqrt((ux - px_x) ** 2 + (vy - px_y) ** 2)
        rad = r0 + t * (r1 - r0)
        cov = np.clip((rad - dist) / (1.4 / W), 0.0, 1.0)
        mask = cov > 0.01
        if not np.any(mask):
            return
        ridge = np.clip(1.0 - dist / np.maximum(rad, 1e-5), 0.0, 1.0)
        col = col0[None, None, :] * (1.0 - t[..., None]) + col1[None, None, :] * t[..., None]
        col = col * (0.72 + 0.40 * ridge[..., None])
        sub_rgba = rgba[r_min:r_max, c0:c1]
        sub_h = height_map[r_min:r_max, c0:c1]
        a = cov[..., None]
        sub_rgba[..., :3] = sub_rgba[..., :3] * (1.0 - a) + col * a
        sub_rgba[..., 3] = np.maximum(sub_rgba[..., 3], cov)
        sub_h[:] = np.maximum(sub_h, h_val * ridge * cov)

    # Central woody bough stem + wide fanning sub-branchlets + thick overlapping spruce needle clusters
    branchlets = [(0.5, 0.01, 0.5, 0.94, 0.018, 0.005)]
    for i in range(15):
        t_stem = 0.04 + i * 0.058
        # Fan wide across the middle and lower hem (matching conical skirt flare), tapering only at the very tip
        fan_env = math.sin(min(1.0, t_stem * 1.12) * math.pi * 0.82)
        for side in (-1, 1):
            spread = (0.14 + 0.34 * fan_env) * side * rng.uniform(0.88, 1.10)
            tip_v = min(0.98, t_stem + 0.19)
            bx1 = np.clip(0.5 + spread, 0.03, 0.97)
            branchlets.append((0.5, t_stem, float(bx1), tip_v, 0.010, 0.0035))
            for sub in (0.35, 0.68):
                sx0 = 0.5 + spread * sub
                sy0 = t_stem + (tip_v - t_stem) * sub
                sx1 = np.clip(sx0 + spread * 0.34 * rng.uniform(0.75, 1.18), 0.03, 0.97)
                sy1 = min(0.98, sy0 + 0.11)
                branchlets.append((float(sx0), sy0, float(sx1), sy1, 0.007, 0.0025))

    # 1. Draw dense background & foreground needle fascicles along every branchlet
    for (x0, y0, x1, y1, r0, r1) in branchlets:
        length = math.hypot(x1 - x0, y1 - y0)
        steps = max(12, int(length * 165))
        ang_base = math.atan2(y1 - y0, x1 - x0)
        for s in range(steps):
            ft = s / max(1, steps - 1)
            bx = x0 + (x1 - x0) * ft
            by = y0 + (y1 - y0) * ft
            for side in (-1, 1):
                for layer in range(2):
                    n_ang = ang_base + side * rng.uniform(0.35, 0.95) + rng.uniform(-0.14, 0.14)
                    n_len = rng.uniform(0.048, 0.085) * (1.0 - 0.22 * by)
                    nx1 = bx + math.cos(n_ang) * n_len
                    ny1 = by + math.sin(n_ang) * n_len
                    shade = rng.uniform(0.78, 1.20) * (0.70 + 0.38 * by)
                    c_base = np.clip(dark_green * shade, 0.01, 0.6)
                    c_tip = np.clip(tip_green * shade, 0.02, 0.65)
                    draw_segment(bx, by, nx1, ny1, 0.0082, 0.0030, c_base, c_tip, 0.45 + 0.45 * layer)

    # 2. Draw woody twigs slightly recessed under/among needles
    for idx, (x0, y0, x1, y1, r0, r1) in enumerate(branchlets[:9]):
        draw_segment(x0, y0, x1, y1, r0, r1, wood_col * 0.85, wood_col * 1.1, 0.55)

    # Convert height_map to tangent-space OpenGL normal map
    dzdx = np.gradient(height_map, axis=1) * 3.5
    dzdy = np.gradient(height_map, axis=0) * 3.5
    nx = -dzdx
    ny = -dzdy
    nz = np.ones_like(height_map)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
    nor = np.ones((H, W, 4), dtype=np.float32)
    nor[..., 0] = (nx / nlen) * 0.5 + 0.5
    nor[..., 1] = (ny / nlen) * 0.5 + 0.5
    nor[..., 2] = (nz / nlen) * 0.5 + 0.5

    # Bleed RGB into transparent pixels so mipmaps stay rich green instead of dark-fringed
    rgb_bleed = rgba[..., :3].copy()
    alpha = rgba[..., 3].copy()
    solid = alpha > 0.35
    mean_green = rgb_bleed[solid].mean(axis=0) if np.any(solid) else base_green
    rgba[~solid, :3] = mean_green

    diff_img = bpy.data.images.new('pine_bough_rgba', W, H, alpha=True, float_buffer=False)
    diff_img.colorspace_settings.name = 'sRGB'
    diff_img.pixels.foreach_set(rgba.ravel())
    diff_img.pack()

    nor_img = bpy.data.images.new('pine_bough_nor', W, H, alpha=False, float_buffer=False)
    nor_img.colorspace_settings.name = 'Non-Color'
    nor_img.pixels.foreach_set(nor.ravel())
    nor_img.pack()

    return diff_img, nor_img


def create_pbr_material(name, diff_img, nor_img=None, arm_img=None, roughness=0.82, alpha_clip=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = 0.0
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.35
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_d = nt.nodes.new('ShaderNodeTexImage')
    tex_d.image = diff_img
    nt.links.new(tex_d.outputs['Color'], bsdf.inputs['Base Color'])

    if alpha_clip:
        if hasattr(mat, 'blend_method'):
            mat.blend_method = 'CLIP'
        if hasattr(mat, 'alpha_threshold'):
            mat.alpha_threshold = 0.42
        nt.links.new(tex_d.outputs['Alpha'], bsdf.inputs['Alpha'])

    if arm_img is not None:
        tex_arm = nt.nodes.new('ShaderNodeTexImage')
        tex_arm.image = arm_img
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tex_arm.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])

    if nor_img is not None:
        tex_n = nt.nodes.new('ShaderNodeTexImage')
        tex_n.image = nor_img
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 1.0
        nt.links.new(tex_n.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def build_pine_tree(manifest):
    """
    Build a realistic 10m Alpine conifer (spruce/pine) in two LOD tiers:
      - pine_tree.glb    (~780 tris, 2 materials: bark + alpha-cutout pine boughs)
      - pine_tree_lo.glb (~116 tris, 2 materials: bark + low-poly bough tiers)
    Uses Poly Haven's Bark Brown 02 PBR textures and Pine Sapling Medium twig palette.
    """
    bark_meta = manifest['textures']['bark']['maps']
    twig_diff = os.path.join(
        os.path.dirname(manifest['models']['tree']['gltf']),
        'textures', 'pine_sapling_medium_twig_diff_1k.jpg'
    )

    for lod in ('hi', 'lo'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        rng = random.Random(108)

        bark_diff = bpy.data.images.load(bark_meta['diff']['path'])
        bark_diff.colorspace_settings.name = 'sRGB'
        bark_nor = bpy.data.images.load(bark_meta['nor']['path']) if lod == 'hi' else None
        if bark_nor:
            bark_nor.colorspace_settings.name = 'Non-Color'
        bark_arm = bpy.data.images.load(bark_meta['arm']['path']) if lod == 'hi' else None
        if bark_arm:
            bark_arm.colorspace_settings.name = 'Non-Color'

        bough_size = 512 if lod == 'hi' else 256
        bough_diff, bough_nor = synthesize_pine_bough_textures(twig_diff, size=bough_size)

        bark_mat = create_pbr_material('pine_bark', bark_diff, bark_nor, bark_arm, roughness=0.90, alpha_clip=False)
        bough_mat = create_pbr_material(
            'pine_foliage', bough_diff, bough_nor if lod == 'hi' else None, None, roughness=0.78, alpha_clip=True
        )

        # 1. Tapered organic trunk mesh (height 9.6 m, base at z = -0.15 m)
        bm_trunk = bmesh.new()
        uv_trunk = bm_trunk.loops.layers.uv.new('UVMap')
        radial_segs = 10 if lod == 'hi' else 5
        height_rings = 9 if lod == 'hi' else 4
        tree_h = 9.8
        rings = []
        for r_idx in range(height_rings + 1):
            t = r_idx / height_rings
            z = -0.15 + t * (tree_h * 0.92)
            # Flared root buttress near bottom, smooth taper upward
            flare = 1.38 if r_idx == 0 else (1.14 if r_idx == 1 else 1.0)
            rad = (0.30 * (1.0 - 0.86 * (t ** 0.82))) * flare
            sway_x = math.sin(t * 2.4) * 0.08
            sway_y = math.cos(t * 1.9) * 0.06 - 0.06
            ring_verts = []
            for s in range(radial_segs):
                ang = (s / radial_segs) * math.tau
                lobe = 1.0 + (0.14 * math.sin(ang * 4.0) if r_idx <= 1 else 0.03 * math.sin(ang * 3.0 + r_idx))
                vx = sway_x + math.cos(ang) * rad * lobe
                vy = sway_y + math.sin(ang) * rad * lobe
                ring_verts.append(bm_trunk.verts.new((vx, vy, z)))
            rings.append((t, ring_verts))

        for r_idx in range(height_rings):
            t0, rv0 = rings[r_idx]
            t1, rv1 = rings[r_idx + 1]
            for s in range(radial_segs):
                sn = (s + 1) % radial_segs
                u0, u1 = s / radial_segs * 1.5, (s + 1) / radial_segs * 1.5
                v0, v1 = t0 * 6.0, t1 * 6.0
                f = bm_trunk.faces.new((rv0[s], rv0[sn], rv1[sn], rv1[s]))
                f.smooth = True
                for loop, uv in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                    loop[uv_trunk].uv = uv

        # Add short woody primary branch stubs on hi LOD
        if lod == 'hi':
            for tier in range(6):
                tz = 1.8 + tier * 1.1
                for b in range(4):
                    ang = tier * 1.3 + b * (math.tau / 4)
                    b_len = (1.15 - tier * 0.14)
                    p0 = Vector((0, 0, tz))
                    p1 = Vector((math.cos(ang) * b_len, math.sin(ang) * b_len, tz - 0.18))
                    perp = Vector((-math.sin(ang), math.cos(ang), 0)) * 0.045
                    upv = Vector((0, 0, 0.04))
                    v_a = bm_trunk.verts.new(p0 - perp + upv)
                    v_b = bm_trunk.verts.new(p0 + perp + upv)
                    v_c = bm_trunk.verts.new(p1 + perp * 0.35)
                    v_d = bm_trunk.verts.new(p1 - perp * 0.35)
                    f = bm_trunk.faces.new((v_a, v_b, v_c, v_d))
                    f.smooth = True
                    for loop, uv in zip(f.loops, ((0, 0), (0.3, 0), (0.3, 1), (0, 1))):
                        loop[uv_trunk].uv = uv

        trunk_mesh = bpy.data.meshes.new('pine_trunk')
        bm_trunk.to_mesh(trunk_mesh)
        bm_trunk.free()
        trunk_obj = bpy.data.objects.new('pine_trunk', trunk_mesh)
        trunk_obj.data.materials.append(bark_mat)
        bpy.context.scene.collection.objects.link(trunk_obj)

        # 2. Lush Volumetric Alpine Conifer Canopy:
        # Combines downward-draped 3D conical bough mantles (visible full-bodied from road eye level!)
        # with radial angled bough fans so there are zero flat horizontal "ladder" gaps from car height.
        bm_fol = bmesh.new()
        uv_fol = bm_fol.loops.layers.uv.new('UVMap')

        def add_conical_bough_skirt(z_apex, z_hem, r_top, r_hem, lobes, yaw_offset, flare_jagged=0.18):
            """Create a scalloped, drooping 3D conical spruce bough mantle tier."""
            segs = lobes * 2
            top_ring = []
            hem_ring = []
            for s in range(segs):
                ang = yaw_offset + (s / segs) * math.tau
                is_tip = (s % 2 == 0)
                rad_mod = (1.0 + flare_jagged) if is_tip else (1.0 - flare_jagged * 0.85)
                z_mod = -0.22 * (r_hem * 0.35) if is_tip else 0.14 * (r_hem * 0.35)
                vt = bm_fol.verts.new((math.cos(ang) * r_top, math.sin(ang) * r_top, z_apex))
                vh = bm_fol.verts.new((math.cos(ang) * r_hem * rad_mod, math.sin(ang) * r_hem * rad_mod, z_hem + z_mod))
                top_ring.append(vt)
                hem_ring.append(vh)

            for s in range(segs):
                sn = (s + 1) % segs
                f = bm_fol.faces.new((top_ring[s], top_ring[sn], hem_ring[sn], hem_ring[s]))
                f.smooth = True
                # Each 2-segment lobe maps cleanly across one full bough sprig (u: 0->0.5->1, v: 0.08->0.98)
                u0 = 0.05 if (s % 2 == 0) else 0.50
                u1 = 0.50 if (s % 2 == 0) else 0.95
                for loop, uv in zip(f.loops, ((u0, 0.06), (u1, 0.06), (u1, 0.98), (u0, 0.98))):
                    loop[uv_fol].uv = uv

        def add_angled_bough_card(origin, yaw, length, width, drop_z, roll_angle):
            """Steeply pitched & rolled bough card so its broad needle face is visible from ground level."""
            dir_xy = Vector((math.cos(yaw), math.sin(yaw), 0.0))
            side_xy = Vector((-math.sin(yaw), math.cos(yaw), 0.0))
            side_tilted = side_xy * math.cos(roll_angle) + Vector((0, 0, math.sin(roll_angle)))
            p_base = origin
            p_mid = origin + dir_xy * (length * 0.52) + Vector((0, 0, -drop_z * 0.38))
            p_tip = origin + dir_xy * length + Vector((0, 0, -drop_z))

            v0l = bm_fol.verts.new(p_base - side_tilted * (width * 0.24))
            v0r = bm_fol.verts.new(p_base + side_tilted * (width * 0.24))
            v1l = bm_fol.verts.new(p_mid - side_tilted * (width * 0.56))
            v1r = bm_fol.verts.new(p_mid + side_tilted * (width * 0.56))
            v2l = bm_fol.verts.new(p_tip - side_tilted * (width * 0.34))
            v2r = bm_fol.verts.new(p_tip + side_tilted * (width * 0.34))

            f1 = bm_fol.faces.new((v0l, v0r, v1r, v1l))
            f2 = bm_fol.faces.new((v1l, v1r, v2r, v2l))
            f1.smooth = f2.smooth = True
            for loop, uv in zip(f1.loops, ((0.06, 0.05), (0.94, 0.05), (0.98, 0.55), (0.02, 0.55))):
                loop[uv_fol].uv = uv
            for loop, uv in zip(f2.loops, ((0.02, 0.55), (0.98, 0.55), (0.88, 0.98), (0.12, 0.98))):
                loop[uv_fol].uv = uv

        if lod == 'hi':
            # 8 overlapping conical bough mantles from z = 1.3m up to the 10.2m spire top
            tiers = 8
            for t_idx in range(tiers):
                tf = t_idx / (tiers - 1)
                z_apex = 2.85 + tf * 7.25
                skirt_h = 1.65 - 0.55 * tf
                z_hem = z_apex - skirt_h
                cone = (1.0 - 0.80 * (tf ** 1.06)) * (0.90 if t_idx == 0 else 1.0)
                r_hem = (2.65 * cone + 0.28) * rng.uniform(0.92, 1.08)
                r_top = max(0.06, r_hem * 0.16)
                lobes = max(4, int(round(7 - tf * 3)))
                yaw_off = t_idx * 2.39996
                add_conical_bough_skirt(z_apex, z_hem, r_top, r_hem, lobes, yaw_off, flare_jagged=0.22)

                # Interleaved steeply-pitched & rolled radial bough cards breaking up the silhouette
                b_cnt = max(3, int(round(6 - tf * 3)))
                for b in range(b_cnt):
                    yaw = yaw_off + (b / b_cnt) * math.tau + 0.35 + rng.uniform(-0.15, 0.15)
                    b_len = r_hem * rng.uniform(0.95, 1.16)
                    b_wid = (1.65 * cone + 0.45) * rng.uniform(0.9, 1.1)
                    roll = (0.52 if (b % 2 == 0) else -0.52)
                    add_angled_bough_card(
                        Vector((0, 0, z_apex - 0.18)), yaw, b_len, b_wid, skirt_h * 0.88, roll
                    )
        else:
            # Far / Phone LOD: 5 overlapping 3D conical scalloped skirts (~88 tris total, thick & lush at any angle!)
            tiers = 5
            for t_idx in range(tiers):
                tf = t_idx / (tiers - 1)
                z_apex = 3.1 + tf * 7.0
                skirt_h = 2.05 - 0.65 * tf
                cone = (1.0 - 0.78 * (tf ** 1.05)) * (0.92 if t_idx == 0 else 1.0)
                r_hem = 2.65 * cone + 0.28
                r_top = max(0.06, r_hem * 0.15)
                lobes = 5 if t_idx < 3 else 4
                add_conical_bough_skirt(z_apex, z_apex - skirt_h, r_top, r_hem, lobes, t_idx * 2.39996, flare_jagged=0.20)

        fol_mesh = bpy.data.meshes.new('pine_foliage')
        bm_fol.to_mesh(fol_mesh)
        bm_fol.free()

        # Bend foliage vertex normals outward/upward from crown axis so lighting wraps volumetrically in 3D
        crown_center = Vector((0.0, 0.0, 4.8))
        loop_normals = []
        for poly in fol_mesh.polygons:
            for li in poly.loop_indices:
                v = fol_mesh.vertices[fol_mesh.loops[li].vertex_index].co
                out_dir = Vector((v.x, v.y, (v.z - crown_center.z) * 0.32 + 0.85))
                if out_dir.length < 1e-4:
                    out_dir = Vector((0, 0, 1))
                out_dir.normalize()
                n = (poly.normal * 0.25 + out_dir * 0.75).normalized()
                loop_normals.append(n)
        fol_mesh.normals_split_custom_set(loop_normals)

        fol_obj = bpy.data.objects.new('pine_foliage', fol_mesh)
        fol_obj.data.materials.append(bough_mat)
        bpy.context.scene.collection.objects.link(fol_obj)

        log(f'pine_tree ({lod}): trunk={tri_count(trunk_obj)} tris, foliage={tri_count(fol_obj)} tris')
        resize_packed_images(512 if lod == 'hi' else 256, force_rgba_names=('rgba',))
        suffix = '' if lod == 'hi' else '_lo'
        export_glb(os.path.join(SCN_OUT, f'pine_tree{suffix}.glb'))


def main():
    manifest_path = os.path.join(REF_DIR, 'manifest.json')
    with open(manifest_path, 'r', encoding='utf-8') as f:
        manifest = json.load(f)

    log('1/5 Converting PBR texture sets to WebP (hi + lo)...')
    process_textures(manifest)

    log('2/5 Building instanced boulder GLBs...')
    build_boulder(manifest)

    log('3/5 Building instanced grass clump GLBs...')
    build_grass_clump(manifest)

    log('4/5 Building instanced shrub GLBs...')
    build_shrub(manifest)

    log('5/5 Building botanical Alpine pine tree GLBs...')
    build_pine_tree(manifest)

    # Report total published Stage 3 asset sizes
    tex_bytes = sum(os.path.getsize(os.path.join(TEX_OUT, f)) for f in os.listdir(TEX_OUT))
    scn_bytes = sum(os.path.getsize(os.path.join(SCN_OUT, f)) for f in os.listdir(SCN_OUT))
    log(f'DONE! assets/textures = {tex_bytes/1048576:.2f} MB, assets/scenery = {scn_bytes/1048576:.2f} MB, total = {(tex_bytes+scn_bytes)/1048576:.2f} MB')


if __name__ == '__main__':
    main()
