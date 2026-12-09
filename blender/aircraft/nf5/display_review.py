"""Repeatable photo comparison poses and fitting close-ups for the aerobatic display livery."""

import math
import os
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

import geom as G
import util


def render(outdir, samples):
    d = Path(outdir)
    d.mkdir(parents=True, exist_ok=True)
    sc = util.setup_cycles(
        samples=samples, width=1440, height=810, gpu=os.environ.get("NF5_DEVICE", "GPU").upper() != "CPU"
    )
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    # Neutral open-daylight background. Maintain readable light on the lower skin on underside views.
    world = bpy.data.worlds.new("Review daylight")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.48, 0.56, 0.69, 1)
    bg.inputs[1].default_value = 0.7
    sun = util.add_sun(elevation_deg=46, azimuth_deg=230, strength=2.4)
    sun.data.angle = math.radians(9)

    def area(location, target, energy, size):
        lamp = bpy.data.lights.new("Soft reflection", "AREA")
        lamp.energy = energy
        lamp.shape = "DISK"
        lamp.size = size
        ob = bpy.data.objects.new("Soft reflection", lamp)
        sc.collection.objects.link(ob)
        ob.location = location
        ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()

    area((-6, 4, 7), (0, 0, 0), 2200, 10)
    area((5, -7, 2), (0, 0, 0), 1300, 7)
    gear = {
        o: o.matrix_basis.copy()
        for o in sc.objects
        if o.name.startswith(("gear_main_", "gear_nose", "gear_door_"))
    }

    def pose(flying, canopy=0, brake=0):
        for o, neutral in gear.items():
            angle = 0
            if flying:
                angle = o.get("retract_angle", 0)
            elif o.get("sequence") == "leg":
                angle = o.get("open_angle", 0)
            o.matrix_basis = neutral @ Matrix.Rotation(angle, 4, "X")
            if "retract_angle" in o:
                for child in [o, *o.children_recursive]:
                    child.hide_render = flying
        for nm, v in [("canopy", canopy), ("ctl_speedbrake_L", brake), ("ctl_speedbrake_R", brake)]:
            o = bpy.data.objects[nm]
            if nm not in neutral_poses:
                neutral_poses[nm] = o.matrix_basis.copy()
            o.matrix_basis = neutral_poses[nm] @ Matrix.Rotation(v, 4, "X")
        bpy.context.view_layer.update()

    neutral_poses = {}

    def shot(name, loc, look, scale, nose_angle=None):
        cam = util.add_camera(loc, look, 50, name="review_" + name)
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = scale
        if nose_angle is not None:
            n = cam.rotation_euler.to_quaternion().inverted() @ Vector((0, 1, 0))
            roll = math.atan2(n.y, n.x) - math.radians(nose_angle)
            cam.matrix_world = cam.matrix_basis @ Matrix.Rotation(roll, 4, "Z")
        util.render_still(str(d / (name + ".png")))

    # In flight the game hides the folded leg mesh after the doors close.
    look = (0, 0.55, 0.17)
    pose(True)
    shot("side", (-29, 1.8, -2), look, 15.7)
    shot("under34", (8.5, 15, -12), look, 17.0, 37)
    shot("bottom", (-2, -2, -28), look, 17.8, -20)
    shot("top", (-6, -4, 20), look, 18.7, 155)
    pose(False, canopy=0.8)
    shot("front34", (10, 20, 3.3), look, 14.5)
    pose(False)
    shot("rear34", (20, -9, 3.5), look, 15.1, 8)
    # Detail plates use real game pivots at rest/open; no coplanar overlays.
    shot("intake_canopy", (-4.3, 4.7, 1.65), G.bl(5.78, -0.12, 1.86), 4.7)
    shot("nozzles", (2.6, -11.8, 1.6), G.bl(13.62, 0, 1.44), 3.0)
    shot("main_gear", (-0.37, -4.2, -0.92), G.bl(8.95, -1.66, 0.56), 2.05)
    pose(False, brake=0.78)
    shot("nose_bay", (1.2, 5.4, -2.75), G.bl(4.12, 0, 0.74), 2.08)
