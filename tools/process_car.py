"""
Apex Racer - car model pipeline (run headless in Blender 4.2+ / 5.x):

  blender -b --factory-startup -P tools/process_car.py -- <car_id> <source.gltf> <out_dir>

Turns a Sketchfab glTF export into game-ready GLBs:
  - removes badges, number plates, the Sketchfab lighting rig and display-only shells
  - paints logos out of textures
  - rebuilds the wheels as four assemblies:  wheel_XX (steer pivot at the wheel centre)
        -> wheel_XX_spin (rim, tyre, disc; spins about local X)  +  calipers (fixed)
  - joins the rest of the body into one object, renames the key materials to
    'paint' (recoloured in game) and 'taillight' (brake-light glow)
  - places the car with the ground at y=0, centred between the axles, facing +Z
  - writes two levels of detail with Draco-compressed meshes and WebP textures:
        <car_id>.glb      desktop  (higher triangle budget, 1024px textures)
        <car_id>_lo.glb   phones   (low triangle budget, 512px textures)
"""

import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

CARS = {
    'porsche911': {
        'delete_materials': ['logo', 'license', 'coat', 'Material'],   # badges, plates, display shell, baked ground
        'delete_name_prefixes': ['Hemi'],
        'wheel_objects': ['Cylinder.000_0', 'Cylinder.000_1', 'Cylinder.000_2', 'Cylinder.000_3',
                          'Cylinder.001_0', 'Cylinder.001_1', 'Cylinder.001_2', 'Cylinder.001_3'],
        'caliper_material': 'Material.001',
        'tyre_material': 'rubber',
        'rename_materials': {'paint': 'paint', 'tex_shiny': 'taillight'},
        # (image name contains, normalized top-left rects to fill black)
        'paint_out_rects': [('tex_shiny', [(0.40, 0.06, 0.63, 0.34), (0.08, 0.39, 0.94, 0.62)])],
        'paint_out_circles': [],
        'tri_budget': {'hi': 150000, 'lo': 32000},
    },
    'bmw_e30': {
        'delete_materials': ['BMW_E30_M3_EMBLEMS', 'Logo_Plane'],
        'delete_name_prefixes': [],
        'wheel_materials': ['BMW_E30_M3_RIM', 'BMW_E30_M3_TIRE', 'Brake_Disc', 'Brembo_Calipers'],
        'caliper_material': 'Brembo_Calipers',
        'tyre_material': 'BMW_E30_M3_TIRE',
        'rename_materials': {'BMW_E30_M3_PAINT': 'paint', 'BMW_E30_M3_TAILLIGHT_REFLECTOR': 'taillight'},
        'paint_out_rects': [],
        # (image name contains, centre x, centre y, radius) normalized, top-left origin; filled with the
        # average of the ring just outside, so the cap matches the surrounding metal
        'paint_out_circles': [('BMW_E30_M3_RIM', 0.4125, 0.559, 0.145)],
        'tri_budget': {'hi': 120000, 'lo': 30000},
    },
}

TEXTURE_MAX = {'hi': 1024, 'lo': 512}


def log(*a):
    print('[process_car]', *a, flush=True)


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def mesh_objects():
    return [o for o in bpy.data.objects if o.type == 'MESH']


def select_only(objs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def materials_of(obj):
    return [s.material.name for s in obj.material_slots if s.material]


def apply_all_transforms():
    """Unparent every mesh (keeping its world transform) and bake transforms into the vertices."""
    meshes = mesh_objects()
    select_only(meshes)
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.make_single_user(object=True, obdata=True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in [o for o in bpy.data.objects if o.type != 'MESH']:
        bpy.data.objects.remove(o, do_unlink=True)


def paint_out(cfg):
    for img in bpy.data.images:
        rects = [r for key, rs in cfg['paint_out_rects'] if key in img.name for r in rs]
        circles = [c[1:] for c in cfg['paint_out_circles'] if c[0] in img.name]
        if not rects and not circles or img.size[0] == 0:
            continue
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)            # Blender rows run bottom-up
        is_normal = 'normal' in img.name.lower()
        for x0, y0, x1, y1 in rects:
            r0, r1 = int((1 - y1) * h), int((1 - y0) * h)
            c0, c1 = int(x0 * w), int(x1 * w)
            px[r0:r1, c0:c1, :3] = (0.5, 0.5, 1.0) if is_normal else 0.0
        for cx, cy, rad in circles:
            yy, xx = np.mgrid[0:h, 0:w]
            u = (xx + 0.5) / w
            v = 1 - (yy + 0.5) / h
            d = np.sqrt((u - cx) ** 2 + (v - cy) ** 2)
            inside = d < rad
            ring = (d >= rad * 1.04) & (d < rad * 1.18)
            fill = (0.5, 0.5, 1.0) if is_normal else px[ring, :3].mean(axis=0)
            px[inside, :3] = fill
        img.pixels.foreach_set(px.ravel())
        img.update()
        log('painted out branding in', img.name)


def prepare_materials(cfg):
    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == 'BSDF_PRINCIPLED':
                # Transmission forces an extra full-scene render pass per frame in three.js; plain
                # alpha-blended glass looks the same at racing distances
                for name in ('Transmission Weight', 'Transmission'):
                    if name in node.inputs:
                        node.inputs[name].default_value = 0.0
    for old, new in cfg['rename_materials'].items():
        if old in bpy.data.materials:
            bpy.data.materials[old].name = new


def build_wheels(cfg):
    """Return {corner: (centre, spin_obj, caliper_obj)} with corners FL, FR, RL, RR.
    Blender space here: front is -Y, the car's left is +X."""
    if 'wheel_objects' in cfg:
        parts = [bpy.data.objects[n] for n in cfg['wheel_objects'] if n in bpy.data.objects]
    else:
        parts = [o for o in mesh_objects() if any(m in cfg['wheel_materials'] for m in materials_of(o))]
    log('wheel source objects', len(parts))

    # Split every wheel mesh into loose pieces, then sort the pieces into corners by position
    pieces = []
    for obj in parts:
        select_only([obj])
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.separate(type='LOOSE')
        bpy.ops.object.mode_set(mode='OBJECT')
        pieces.extend([o for o in bpy.context.selected_objects])
    corners = {}
    for p in pieces:
        c = sum((v.co for v in p.data.vertices), Vector()) / max(1, len(p.data.vertices))
        key = ('F' if c.y < 0 else 'R') + ('L' if c.x > 0 else 'R')
        is_caliper = cfg['caliper_material'] in materials_of(p)
        corners.setdefault(key, {'spin': [], 'caliper': [], 'tyre': []})
        corners[key]['caliper' if is_caliper else 'spin'].append(p)
        if cfg['tyre_material'] in materials_of(p):
            corners[key]['tyre'].append(p)

    result = {}
    for key, grp in corners.items():
        tyre_objs = grp['tyre'] or grp['spin']
        pts = np.array([tuple(v.co) for t in tyre_objs for v in t.data.vertices])
        # The axle is the tyre's thinnest direction. Some models are posed with the front wheels
        # steered: turn them straight (about the vertical axis) so the game's steering starts at 0.
        centre_np = pts.mean(axis=0)
        evals, evecs = np.linalg.eigh(np.cov((pts - centre_np).T))
        axle = evecs[:, np.argmin(evals)]
        yaw = math.atan2(axle[1], axle[0])
        yaw = (yaw + math.pi / 2) % math.pi - math.pi / 2        # axle direction has no sign
        if abs(yaw) > math.radians(0.5):
            log(f'wheel {key}: straightening {math.degrees(yaw):.1f} deg of steer')
            from mathutils import Matrix
            rot = Matrix.Translation(Vector(centre_np)) @ Matrix.Rotation(-yaw, 4, 'Z') @ Matrix.Translation(-Vector(centre_np))
            for o in grp['spin'] + grp['caliper']:
                o.data.transform(o.matrix_world.inverted() @ rot @ o.matrix_world)
                o.data.update()
            pts = np.array([tuple(v.co) for t in tyre_objs for v in t.data.vertices])
        # Wheel centre = centre of the (straightened) tyre's bounding box
        mn = Vector(pts.min(axis=0)); mx = Vector(pts.max(axis=0))
        centre = (mn + mx) / 2
        radius = (mx.z - mn.z) / 2

        def join(objs, name):
            if not objs:
                return None
            select_only(objs, objs[0])
            if len(objs) > 1:
                bpy.ops.object.join()
            o = bpy.context.view_layer.objects.active
            o.name = name
            o.data.name = name
            bpy.context.scene.cursor.location = centre
            bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
            return o

        spin = join(grp['spin'], f'wheel_{key}_spin')
        caliper = join(grp['caliper'], f'wheel_{key}_caliper')
        result[key] = (centre, radius, spin, caliper)

    # A steered wheel swings around its kingpin, which sits inboard of the wheel, so straightening
    # each wheel in place leaves the left and right wheels staggered fore/aft. Line each axle up.
    for axle in ('F', 'R'):
        keys = [k for k in result if k[0] == axle]
        if len(keys) != 2:
            continue
        mean_y = sum(result[k][0].y for k in keys) / 2
        for k in keys:
            centre, radius, spin, caliper = result[k]
            shift = Vector((0, mean_y - centre.y, 0))
            for o in (spin, caliper):
                if o:
                    o.location += shift
            result[k] = (centre + shift, radius, spin, caliper)
    for k, (centre, radius, _, _) in result.items():
        log(f'wheel {k}: centre {tuple(round(v, 3) for v in centre)} radius {radius:.3f}')
    return result


def decimate(objs, ratio):
    if ratio >= 0.999:
        return
    for o in objs:
        select_only([o])
        mod = o.modifiers.new('decimate', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)


def resize_textures(max_size):
    for img in list(bpy.data.images):
        w, h = img.size
        if w == 0:
            continue
        if max(w, h) > max_size:
            s = max_size / max(w, h)
            img.scale(max(1, int(w * s)), max(1, int(h * s)))
            w, h = img.size
        if img.is_float or img.depth not in (24, 32):
            # Greyscale or 16-bit source PNGs, which the WebP writer rejects: copy to 8-bit RGBA
            px = np.empty(w * h * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            new = bpy.data.images.new(img.name + '_8bit', w, h, alpha=True, float_buffer=False)
            new.colorspace_settings.name = img.colorspace_settings.name
            new.alpha_mode = img.alpha_mode
            new.pixels.foreach_set(px)
            new.pack()
            img.user_remap(new)
            bpy.data.images.remove(img)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    car_id, src, out_dir = argv[0], argv[1], argv[2]
    cfg = CARS[car_id]
    os.makedirs(out_dir, exist_ok=True)

    for lod in ('hi', 'lo'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=src)
        log(car_id, lod, 'imported', len(mesh_objects()), 'meshes', sum(tri_count(o) for o in mesh_objects()), 'tris')

        # 1. Remove badges, plates, display-only extras
        for o in list(bpy.data.objects):
            mats = materials_of(o) if o.type == 'MESH' else []
            if (mats and all(m in cfg['delete_materials'] for m in mats)) or \
               any(o.name.startswith(p) for p in cfg['delete_name_prefixes']) or o.type in ('LIGHT', 'CAMERA'):
                bpy.data.objects.remove(o, do_unlink=True)
        apply_all_transforms()
        paint_out(cfg)
        prepare_materials(cfg)

        # 2. Wheels into four assemblies, everything else into one body
        wheels = build_wheels(cfg)
        wheel_objs = {o for (_, _, s, c) in wheels.values() for o in (s, c) if o}
        body_objs = [o for o in mesh_objects() if o not in wheel_objs]
        select_only(body_objs, body_objs[0])
        bpy.ops.object.join()
        body = bpy.context.view_layer.objects.active
        body.name = body.data.name = 'body'

        # 3. Decimate to the triangle budget (wheels keep a bit more detail: they're round and close)
        total = sum(tri_count(o) for o in mesh_objects())
        ratio = min(1.0, cfg['tri_budget'][lod] / total)
        decimate([body], ratio)
        decimate(list(wheel_objs), min(1.0, ratio * 1.4))
        log(car_id, lod, f'decimated {total} -> {sum(tri_count(o) for o in mesh_objects())} tris (ratio {ratio:.3f})')

        # 4. Ground at 0, centred between the axles and across the width
        centres = [c for (c, _, _, _) in wheels.values()]
        radii = [r for (_, r, _, _) in wheels.values()]
        mid = sum(centres, Vector()) / len(centres)
        ground = min(c.z - r for c, r in zip(centres, radii))
        offset = Vector((-mid.x, -mid.y, -ground))
        for o in mesh_objects():
            o.location += offset

        # 5. Wheel pivots: empty at each wheel centre, spin mesh and calipers as children
        for key, (centre, radius, spin, caliper) in wheels.items():
            pivot = bpy.data.objects.new(f'wheel_{key}', None)
            bpy.context.scene.collection.objects.link(pivot)
            pivot.location = centre + offset
            pivot['radius'] = round(radius, 4)
            # The pivot's world matrix only updates on a view-layer update; parenting before that
            # would keep the children's world offset on top of the pivot's (double offset)
            bpy.context.view_layer.update()
            for child in (spin, caliper):
                if child:
                    world = child.matrix_world.copy()
                    child.parent = pivot
                    child.matrix_world = world

        resize_textures(TEXTURE_MAX[lod])

        out = os.path.join(out_dir, f'{car_id}.glb' if lod == 'hi' else f'{car_id}_lo.glb')
        bpy.ops.export_scene.gltf(
            filepath=out, export_format='GLB', export_yup=True, export_apply=True,
            export_cameras=False, export_lights=False, export_extras=True,
            export_image_format='WEBP', export_image_quality=88,
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
            export_draco_position_quantization=14, export_draco_normal_quantization=10,
            export_draco_texcoord_quantization=12)
        log(car_id, lod, 'wrote', out, os.path.getsize(out) // 1024, 'KB')


main()
