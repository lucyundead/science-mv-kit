# Build this MV's 3D models in Blender (headless) and export them as glTF binaries into assets/model/.
#   "%LOCALAPPDATA%\Microsoft\WindowsApps\BlenderFoundation.Blender_ppwjx1n5r4v9t\blender-launcher.exe" -b --factory-startup
#       --python tools\blender\make_models.py -- <project folder>
# Builder helpers after Second Light's make_models.py. Units: metres. Blender is z-up; the glTF export turns
# that into y-up (Blender +y -> glTF -z), the app's frame. Each material's base colour is a brightness factor for the app.
#  - telescope8m.glb: a large optical telescope round an 8.2 m primary (VLT unit telescopes and Subaru are 8.2 m),
#    drawn Subaru-like with a prime-focus camera. The origin is the primary's vertex; the primary itself (the paraboloid
#    y = r^2 / 26, r <= 4.1 m, focus 6.5 m up) is drawn by the app (parallax.ts), so the cell is open on top. The shape is
#    a drawing to these proportions, not a survey of a real telescope.
#  - jwst.glb: the James Webb Space Telescope at its published sizes (NASA/STScI fact sheets): 18 gold hexagonal
#    segments 1.32 m flat to flat in two rings round an empty centre (6.5 m), the 0.74 m secondary 7 m in front on three
#    struts, the five-layer sunshield 21.2 m x 14.2 m below, the spacecraft bus, solar array and antenna under it.
#    Colours are real (gold, the violet-silver Kapton, dark structure); details (backplane, tower, bus) are simplified.
#    Boresight +y (Blender) = -z (glTF); the origin is the sunshield's centre.
#  - dish_base.glb + dish_el.glb: a generic 12 m radio dish (ALMA/APEX/SMT class) in two parts so the app can turn it:
#    the base (pad, pedestal, azimuth housing, yoke) and the elevation part (reflector, a paraboloid f = 4.8 m, f/D 0.4;
#    backing ribs, receiver cabin, quadrupod, subreflector) which tilts about the elevation axis (x) at 7.0 m. The
#    reflector looks up (+z Blender = +y glTF) at tilt 0. Used for the EHT's 2017 sites (blackhole.ts), not to scale.
#  - rubin.glb: the Vera C. Rubin Observatory on Cerro Pachón, after NSF-DOE Rubin Observatory photos (used as
#    references only): the summit platform, the dome (about 30 m across; its slit open to the sky, vent gates round the
#    carousel), the telescope seen through the slit, the support building.
#    Approximate proportions; the slit faces +y (Blender).
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
OUT = os.path.join(ROOT, 'assets', 'model')
TAU = 2 * math.pi


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, g):
    """A material whose base colour the app reads: a grey g, or an (r, g, b) colour (linear)."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    c = (g, g, g) if isinstance(g, (int, float)) else tuple(g)
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (c[0], c[1], c[2], 1)
    return m


class Builder:
    """Collects faces per material into one bmesh, then makes one object."""
    def __init__(self):
        self.bm = bmesh.new(); self.mats = []

    def mi(self, m):
        if m not in self.mats: self.mats.append(m)
        return self.mats.index(m)

    def quad(self, pts, m):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs); f.material_index = self.mi(m); return f

    def box(self, c, s, m, rot=None):
        """Box at centre c with size s (x, y, z), optionally rotated by a 3x3 Matrix."""
        hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2
        P = [Vector((x, y, z)) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
        if rot: P = [rot @ p for p in P]
        P = [Vector(c) + p for p in P]
        for f in [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]:
            self.quad([P[i] for i in f], m)

    def wall(self, r, z0, z1, n, m, out=True, a0=0.0, a1=TAU):
        """A cylindrical wall (axis z) of radius r from z0 to z1, n facets, normals out (or in)."""
        for i in range(n):
            t0, t1 = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
            q = [(r * math.cos(t0), r * math.sin(t0), z0), (r * math.cos(t1), r * math.sin(t1), z0),
                 (r * math.cos(t1), r * math.sin(t1), z1), (r * math.cos(t0), r * math.sin(t0), z1)]
            self.quad(q if out else q[::-1], m)

    def ring(self, r0, r1, z, n, m, up=True):
        """A flat annulus at height z between radii r0 < r1 (r0 = 0: a disc), facing up (or down)."""
        for i in range(n):
            t0, t1 = TAU * i / n, TAU * (i + 1) / n
            q = [(r0 * math.cos(t0), r0 * math.sin(t0), z), (r1 * math.cos(t0), r1 * math.sin(t0), z),
                 (r1 * math.cos(t1), r1 * math.sin(t1), z), (r0 * math.cos(t1), r0 * math.sin(t1), z)]
            if r0 == 0: q = q[1:]
            self.quad(q if up else q[::-1], m)

    def drum(self, r, z0, z1, n, m, rin=0.0):
        """A closed cylinder (or a thick ring if rin > 0) on the z axis."""
        self.wall(r, z0, z1, n, m)
        if rin > 0: self.wall(rin, z0, z1, n, m, out=False)
        self.ring(rin, r, z1, n, m, up=True); self.ring(rin, r, z0, n, m, up=False)

    def tube(self, a, b, r, m, n=10):
        """A round tube from a to b, radius r, n facets, capped."""
        a, b = Vector(a), Vector(b); ax = (b - a).normalized()
        up = Vector((0, 0, 1)) if abs(ax.z) < 0.95 else Vector((1, 0, 0))
        u = ax.cross(up).normalized(); v = ax.cross(u).normalized()
        ra = [a + r * (math.cos(TAU * i / n) * u + math.sin(TAU * i / n) * v) for i in range(n)]
        rb = [b + r * (math.cos(TAU * i / n) * u + math.sin(TAU * i / n) * v) for i in range(n)]
        for i in range(n):
            j = (i + 1) % n; self.quad([ra[i], ra[j], rb[j], rb[i]], m)
        self.poly(ra[::-1], m); self.poly(rb, m)

    def disc_x(self, cx, r, w, n, m, cz=0.0):
        """A drum whose axis is x: centre (cx, 0, cz), radius r, width w (bearings, axles)."""
        P0 = [Vector((cx - w / 2, r * math.cos(TAU * i / n), cz + r * math.sin(TAU * i / n))) for i in range(n)]
        P1 = [Vector((cx + w / 2, r * math.cos(TAU * i / n), cz + r * math.sin(TAU * i / n))) for i in range(n)]
        for i in range(n):
            j = (i + 1) % n; self.quad([P0[i], P0[j], P1[j], P1[i]], m)
        self.poly(P0, m); self.poly(P1[::-1], m)

    def poly(self, pts, m):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs); f.material_index = self.mi(m)

    def obj(self, name):
        me = bpy.data.meshes.new(name)
        self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        for m in self.mats: me.materials.append(m)
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        return o


def export(name):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=True,
                              export_yup=True, export_apply=True, export_normals=True, export_materials='EXPORT')
    print('wrote', name)


def telescope():
    reset()
    b = Builder()
    white, steel, dark, black = mat('white', 0.95), mat('steel', 0.62), mat('dark', 0.28), mat('black', 0.08)
    N = 96
    # the mirror cell: a drum round and under the primary (rim at r 4.1, 0.65 m up), open on top, a central hole
    b.wall(4.55, -1.2, 0.85, N, steel)
    b.wall(4.18, -0.25, 0.85, N, dark, out=False)
    b.ring(4.18, 4.55, 0.85, N, steel)
    b.ring(0.55, 4.55, -1.2, N, dark, up=False)
    b.wall(0.55, -1.2, -0.25, 24, black, out=False)                 # the hole through the cell (Cassegrain port)
    # the centre section: a square frame round the cell, 10.8 m across, and the altitude axle stubs on x
    for s in (-1, 1):
        b.box((s * 5.0, 0, -0.45), (0.9, 10.8, 1.5), white)
        b.box((0, s * 5.0, -0.45), (9.1, 0.9, 1.5), white)
        b.disc_x(s * 5.75, 0.75, 0.7, 32, steel)                    # the axle stub
        b.disc_x(s * 6.35, 2.1, 0.5, 64, dark)                      # the altitude bearing
    # the fork: two arms from the azimuth platform up to the bearings
    for s in (-1, 1):
        b.box((s * 6.95, 0, -4.1), (0.8, 3.4, 7.8), white)
        b.box((s * 6.95, 0, -0.1), (0.9, 2.2, 1.0), steel)
    # the azimuth platform and the pier
    b.drum(7.6, -8.8, -8.0, N, steel)
    b.drum(7.9, -9.3, -8.8, N, dark)
    b.drum(4.6, -15.0, -9.3, 64, dark)
    # the Serrurier truss: four V pairs from the centre frame up to the top ring (light falls inside r 3.9)
    R1, Z1, RT, ZT = 4.85, 0.35, 4.3, 7.75
    for k in range(4):
        a0 = TAU * k / 4 + math.pi / 4
        for sgn in (-1, 1):
            a1 = a0 + sgn * 0.36
            b.tube((R1 * math.cos(a0), R1 * math.sin(a0), Z1), (RT * math.cos(a1), RT * math.sin(a1), ZT), 0.13, white, 10)
    # the top ring: a short drum shell, and the spider's four vanes to the prime-focus unit
    b.drum(4.45, ZT, ZT + 0.75, N, white, rin=4.2)
    for k in range(4):
        a = TAU * k / 4
        c = Vector((2.4 * math.cos(a), 2.4 * math.sin(a), ZT + 0.4))
        b.box(c, (3.6, 0.06, 0.5), steel, Matrix.Rotation(a, 3, 'Z'))
    # the prime-focus camera: its focal plane at the focus, 6.5 m above the vertex
    b.drum(0.62, 6.5, 8.9, 48, white)
    b.drum(0.78, 8.9, 9.35, 48, steel)
    b.ring(0.0, 0.5, 6.49, 32, black, up=False)                     # the window, facing the mirror
    b.obj('telescope8m')
    export('telescope8m')


def dish():
    # the base: pad, pedestal, azimuth housing, two yoke arms up to the elevation axis (x) at 7.0 m
    reset(); b = Builder()
    white, grey, dark = mat('white', 0.92), mat('grey', 0.6), mat('dark', 0.25)
    b.drum(1.8, 0.0, 0.5, 32, grey); b.drum(1.15, 0.5, 4.6, 32, white); b.drum(1.65, 4.6, 5.2, 32, grey)
    for s in (-1, 1): b.box((s * 1.6, 0, 6.2), (0.5, 1.5, 2.2), white)
    b.obj('dish_base'); export('dish_base')
    # the elevation part: axle, receiver cabin, reflector (vertex at 7.6 m), ribs behind it, quadrupod, subreflector
    reset(); b = Builder()
    white, grey, dark = mat('white', 0.92), mat('grey', 0.6), mat('dark', 0.25)
    b.disc_x(0.0, 0.45, 2.7, 24, grey, cz=7.0)                                     # the elevation axle
    b.drum(1.0, 6.3, 7.7, 24, white)
    f, NR, NA, Z0 = 4.8, 8, 48, 7.6
    for i in range(NR):
        r0, r1 = 1.0 + 5.0 * i / NR, 1.0 + 5.0 * (i + 1) / NR
        for j in range(NA):
            a0, a1 = TAU * j / NA, TAU * (j + 1) / NA
            P = lambda r, a: (r * math.cos(a), r * math.sin(a), Z0 + r * r / (4 * f))
            q = [P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1)]
            b.quad(q, white)                                                       # the surface, facing up
            b.quad([(x, y, z - 0.08) for (x, y, z) in q[::-1]], grey)               # its back
    for j in range(12):                                                            # the backing ribs
        a = TAU * j / 12
        b.tube((1.0 * math.cos(a), 1.0 * math.sin(a), Z0 - 0.4), (5.8 * math.cos(a), 5.8 * math.sin(a), Z0 + 36 / (4 * f) - 0.2), 0.09, dark, 6)
    for j in range(4):                                                             # the quadrupod and subreflector
        a = TAU * j / 4 + math.pi / 4
        b.tube((5.0 * math.cos(a), 5.0 * math.sin(a), Z0 + 25 / (4 * f)), (0.35 * math.cos(a), 0.35 * math.sin(a), Z0 + f - 0.5), 0.07, grey, 6)
    b.drum(0.45, Z0 + f - 0.55, Z0 + f - 0.35, 24, grey)
    b.obj('dish_el'); export('dish_el')


def rubin():
    reset(); b = Builder()
    white, silver, dark, black, rock = mat('white', 0.88), mat('silver', 0.68), mat('dark', 0.2), mat('black', 0.05), mat('rock', (0.3, 0.27, 0.24))
    b.drum(40.0, -6.0, 0.0, 48, rock)                                              # the levelled summit
    b.drum(14.2, 0.0, 6.0, 64, silver)                                             # the pier building under the dome
    R, SL, N = 15.0, 0.31, 64                                                      # the dome; the slit's half-angle (9 m)
    b.wall(R, 6.0, 14.0, N, white)
    b.wall(R, 14.0, 24.0, N, white, a0=math.pi / 2 + SL, a1=math.pi / 2 - SL + TAU)  # open at the front (+y)
    for k in range(14):                                                            # vent gates round the carousel
        a = math.pi / 2 + SL + 0.05 + (TAU - 2 * SL - 0.1) * (k + 0.5) / 14
        b.box((R * math.cos(a), R * math.sin(a), 10.0), (3.2, 0.3, 4.6), dark, Matrix.Rotation(a + math.pi / 2, 3, 'Z'))
    for i in range(6):                                                             # the roof: a low cone, the slit left open
        z0, z1, r0, r1 = 24.0 + 1.0 * i, 24.0 + 1.0 * (i + 1), R - 2.2 * i, R - 2.2 * (i + 1)
        for j in range(N):
            a0, a1 = TAU * j / N, TAU * (j + 1) / N
            am = (a0 + a1) / 2
            if abs(((am - math.pi / 2 + math.pi) % TAU) - math.pi) < SL * R / max(r0, 1.0): continue
            b.quad([(r0 * math.cos(a0), r0 * math.sin(a0), z0), (r0 * math.cos(a1), r0 * math.sin(a1), z0),
                    (r1 * math.cos(a1), r1 * math.sin(a1), z1), (r1 * math.cos(a0), r1 * math.sin(a0), z1)], white)
    # the telescope inside, tilted to look out through the slit
    b.drum(6.0, 6.0, 9.0, 48, dark)
    b.box((0, 1.5, 14.5), (9.5, 7.0, 9.0), black, Matrix.Rotation(-0.55, 3, 'X'))
    b.box((0, 4.2, 19.6), (10.5, 1.2, 10.5), dark, Matrix.Rotation(-0.55, 3, 'X'))   # the top end, in the slit
    # the support building, east of the dome, with its band of windows
    b.box((36.0, -4.0, 7.0), (40.0, 24.0, 14.0), white)
    b.box((36.0, 8.05, 9.0), (38.0, 0.2, 2.0), black)
    # (the auxiliary telescope's small dome is left out)
    b.obj('rubin'); export('rubin')


def jwst():
    reset()
    b = Builder()
    gold, black, dark, shield, shield_top = mat('gold', (1.0, 0.62, 0.22)), mat('black', 0.05), mat('dark', 0.22), mat('shield', (0.38, 0.32, 0.46)), mat('shield_top', (0.48, 0.41, 0.58))
    bus, panel = mat('bus', 0.55), mat('panel', (0.08, 0.12, 0.3))
    # the sunshield: five flat layers, the gaps opening toward the edges (the V-groove); the outline an elongated hexagon
    out = [(10.6, 0), (5.3, 7.08), (-5.3, 7.08), (-10.6, 0), (-5.3, -7.08), (5.3, -7.08)]
    rim = []
    for i in range(6):
        (x0, y0), (x1, y1) = out[i], out[(i + 1) % 6]
        rim += [(x0 + (x1 - x0) * j / 6, y0 + (y1 - y0) * j / 6) for j in range(6)]
    for k in range(5):
        zc, ze = 0.2 + 0.16 * k, 0.2 + 0.42 * k
        m = shield_top if k == 4 else shield
        for i in range(len(rim)):
            (xa, ya), (xb, yb) = rim[i], rim[(i + 1) % len(rim)]
            b.poly([(0, 0, zc), (xa, ya, ze), (xb, yb, ze)], m)
    for s in (-1, 1): b.tube((0, 0, 0.1), (s * 10.6, 0, 0.1), 0.06, dark, 8)        # the mid-booms
    b.box((0, -7.4, 0.9), (2.6, 0.08, 1.6), shield, Matrix.Rotation(-0.5, 3, 'X'))     # the momentum trim flap (aft)
    # the tower and the backplane, the primary's 18 segments in front of it, facing +y
    Y0, Z0, F = -1.2, 5.0, 1.32 + 0.025                  # the primary's vertex, its centre height, the segment pitch
    b.box((0, Y0 - 0.55, 1.4), (0.9, 0.9, 2.1), dark)
    b.box((0, Y0 - 0.55, Z0), (4.4, 0.7, 6.2), black)
    for s in (-1, 1): b.box((s * 2.35, Y0 - 0.5, Z0), (1.4, 0.55, 3.9), black)
    cen = [(F * math.cos(math.radians(a)), F * math.sin(math.radians(a))) for a in range(30, 360, 60)]
    cen += [(2 * F * math.cos(math.radians(a)), 2 * F * math.sin(math.radians(a))) for a in range(30, 360, 60)]
    cen += [(F * math.sqrt(3) * math.cos(math.radians(a)), F * math.sqrt(3) * math.sin(math.radians(a))) for a in range(0, 360, 60)]
    fl = 7.95                                             # the primary's focal length (radius of curvature 15.9 m)
    for (u, v) in cen:
        r2 = u * u + v * v; sag = r2 / (4 * fl)
        n = Vector((-u / (2 * fl), 1.0, -v / (2 * fl))).normalized()   # the paraboloid's normal (u: x, v: z)
        cx, cy, cz = u, Y0 + sag, Z0 + v
        # a flat-topped hexagon (flat sides up and down), 1.32 m flat to flat, turned to the normal, 6 cm thick
        t1 = Vector((1, 0, 0)); t1 = (t1 - n * t1.dot(n)).normalized(); t2 = n.cross(t1).normalized()
        R0 = 1.32 / math.sqrt(3)
        top = [Vector((cx, cy, cz)) + R0 * (math.cos(TAU * i / 6) * t1 + math.sin(TAU * i / 6) * t2) for i in range(6)]
        bot = [p - n * 0.06 for p in top]
        b.poly(top[::-1], gold); b.poly(bot, black)
        for i in range(6):
            j = (i + 1) % 6; b.quad([top[i], top[j], bot[j], bot[i]], black)
    b.tube((0, Y0 + 0.05, Z0), (0, Y0 + 0.9, Z0), 0.33, black, 16)       # the aft optics in the empty centre
    # the secondary, 7 m in front, facing back, on three struts from the primary's edge
    SM = Vector((0, Y0 + 7.1, Z0))
    b.tube(SM + Vector((0, 0.15, 0)), SM - Vector((0, 0.05, 0)), 0.37, gold, 24)
    for (x, z) in [(0, 3.25), (-2.6, -1.9), (2.6, -1.9)]:
        b.tube((x, Y0 - 0.1, Z0 + z), SM + Vector((x * 0.08, 0.2, z * 0.08)), 0.05, dark, 8)
    # under the sunshield: the bus, the solar array (aft) and the high-gain antenna
    b.box((0, -1.0, -0.8), (2.4, 2.4, 1.4), bus)
    b.box((0, -5.2, -1.2), (2.2, 5.9, 0.06), panel, Matrix.Rotation(0.12, 3, 'X'))
    b.tube((0.8, -0.2, -1.5), (0.8, -0.2, -2.2), 0.05, dark, 8); b.tube((0.8, -0.2, -2.2), (0.8, -0.3, -2.3), 0.32, bus, 20)
    b.obj('jwst')
    export('jwst')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    which = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
    if not which or 'telescope' in which: telescope()
    if not which or 'jwst' in which: jwst()
    if not which or 'dish' in which: dish()
    if not which or 'rubin' in which: rubin()
