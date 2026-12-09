# Render a quick workbench view of each model in assets/model/*.glb into out/wip/model_<name>.png (after Second Light).
#   blender-launcher.exe -b --factory-startup --python tools\blender\preview.py -- <project folder> telescope8m jwst
import bpy, os, sys, math
from mathutils import Vector
ROOT = sys.argv[sys.argv.index('--') + 1]
log = open(os.path.join(ROOT, 'out', 'wip', 'models.txt'), 'w')
for name in sys.argv[sys.argv.index('--') + 2:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'assets', 'model', name + '.glb'))
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    pts = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    log.write(f'{name}: min {tuple(round(x,2) for x in lo)} max {tuple(round(x,2) for x in hi)} tris {sum(len(o.data.polygons) for o in obs)}\n')
    c = (lo + hi) / 2; r = (hi - lo).length
    for k, d in enumerate([Vector((0.9, -1.3, 0.55)), Vector((-0.5, -1.2, 0.25)), Vector((0.75, 1.25, 0.35)), Vector((-0.35, 1.3, 0.1))]):   # two from behind (-y), two from the front (+y)
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.scene.collection.objects.link(cam)
        cam.location = c + d.normalized() * r * 1.1
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc = bpy.context.scene; sc.camera = cam
        sc.render.engine = 'BLENDER_WORKBENCH'; sc.render.resolution_x = 800; sc.render.resolution_y = 600
        sc.display.shading.color_type = 'MATERIAL'; sc.display.shading.show_cavity = True
        sc.render.filepath = os.path.join(ROOT, 'out', 'wip', f'model_{name}_{k}.png')
        bpy.ops.render.render(write_still=True)
log.close()
