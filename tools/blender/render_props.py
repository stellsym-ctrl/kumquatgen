"""Batch-render environment props to flat PNGs at one fixed camera angle.

Run either way:
  blender --background art/blend/props.blend --python tools/blender/render_props.py
  (or paste through the Blender MCP addon while Blender is open)

Output: art/out/<object_name>.png, transparent, orthographic, consistent light.
That fixed angle is what lets a 3D-modelled prop drop into the 2D scene.
"""
import bpy, os, math, sys

OUT = os.path.join(os.getcwd(), "art", "out")
SIZE = 512
ANGLE_DEG = 18.0          # slight downward tilt: matches the side-on game camera
SUN_DEG = 42.0

def setup():
    os.makedirs(OUT, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 128
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"

    cam_data = bpy.data.cameras.new("PropCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 4.0
    cam = bpy.data.objects.new("PropCam", cam_data)
    sc.collection.objects.link(cam)
    cam.location = (0, -8, 8 * math.tan(math.radians(ANGLE_DEG)) + 1.2)
    cam.rotation_euler = (math.radians(90 - ANGLE_DEG), 0, 0)
    sc.camera = cam

    sun_data = bpy.data.lights.new("Key", type="SUN")
    sun_data.energy = 3.2
    sun = bpy.data.objects.new("Key", sun_data)
    sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(SUN_DEG), 0, math.radians(-35))
    return cam

def render_each(cam):
    targets = [o for o in bpy.data.objects
               if o.type == "MESH" and not o.name.startswith("_")]
    for o in bpy.data.objects:
        o.hide_render = o.type == "MESH"
    done = []
    for o in targets:
        o.hide_render = False
        bpy.context.scene.render.filepath = os.path.join(OUT, f"{o.name}.png")
        bpy.ops.render.render(write_still=True)
        o.hide_render = True
        done.append(o.name)
    return done

if __name__ == "__main__":
    cam = setup()
    names = render_each(cam)
    print(f"[kumquat] rendered {len(names)} props -> {OUT}")
    for n in names:
        print("  ", n)
