# Rebuild the kit's glTF models from the project root.
# blender -b --factory-startup --python-exit-code 1 --python tools/blender/make_models.py -- .
# Units are metres. Blender's +Z becomes glTF +Y and Blender's +Y becomes glTF -Z.
# The PBR renderer uses the exported materials, normals and baked vertex colours.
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
#    the base (pad, pedestal, azimuth housing, yoke) and the elevation part (reflector, a paraboloid f = 4.2 m, f/D 0.35;
#    backing ribs, receiver cabin, quadrupod, subreflector) which tilts about the elevation axis (x) at 7.0 m. The
#    reflector looks up (+z Blender = +y glTF) at tilt 0. Used for the EHT's 2017 sites (blackhole.ts), not to scale.
#  - rubin.glb: the Vera C. Rubin Observatory on Cerro Pachón, after NSF-DOE Rubin Observatory photos (used as
#    references only): the summit platform, the dome (about 30 m across; its slit open to the sky, vent gates round the
#    carousel), the telescope seen through the slit, the support building.
#    Approximate proportions; the slit faces -y (Blender).
import bpy, bmesh, math, os, sys
from mathutils.bvhtree import BVHTree
from mathutils import Vector, Matrix

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
OUT = os.path.join(ROOT, 'assets', 'model')
TAU = 2 * math.pi


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, g, metal=0.0, rough=0.46):
    """A material whose base colour the app reads: a grey g, or an (r, g, b) colour (linear)."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    c = (g, g, g) if isinstance(g, (int, float)) else tuple(g)
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (c[0], c[1], c[2], 1)
    shader = m.node_tree.nodes['Principled BSDF'].inputs
    shader['Metallic'].default_value = metal
    shader['Roughness'].default_value = rough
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
        self.poly(P0[::-1], m); self.poly(P1, m)

    def poly(self, pts, m):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs); f.material_index = self.mi(m)

    def obj(self, name):
        me = bpy.data.meshes.new(name)
        self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        for m in self.mats: me.materials.append(m)
        # Face-local vertices allow the undersides of flanges to have their own contact shadows.
        tree = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices[:] for p in me.polygons])
        ao = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        dirs = [Vector((math.cos(i*2.4)*math.sqrt(i/16), math.sin(i*2.4)*math.sqrt(i/16),
                        math.sqrt(1-i/16))) for i in range(16)]
        reach = 3.5 if name == 'rubin' else 0.86
        for face in me.polygons:
            n = face.normal
            if n.length < 0.9: continue
            rot = n.to_track_quat('Z', 'Y')
            rays = [rot @ d for d in dirs]
            for idx in face.vertices:
                pt = me.vertices[idx].co.lerp(face.center, 0.015) + n * 0.003
                hits = [tree.ray_cast(pt, d, reach)[3] for d in rays]
                shade = 1 - 0.86 * sum(1-h/reach for h in hits if h is not None) / len(rays)
                ao.data[idx].color = (shade, shade, shade, 1)

        # Smooth a tube across its longitudinal seam without rounding its end caps.
        by_point = {}
        for v in me.vertices:
            by_point.setdefault(tuple(round(x,5) for x in v.co),[]).append(v.normal.copy())
        normals = []
        for v in me.vertices:
            adjacent = by_point[tuple(round(x,5) for x in v.co)]
            smooth = sum((n for n in adjacent if n.dot(v.normal)>0.78),Vector())
            normals.append(smooth.normalized())
        # Keep the bevel out of the optical figure, even where it meets the face at a shallow angle.
        if name == 'jwst':
            primary = [p for p in me.polygons if me.materials[p.material_index].name == 'gold' and len(p.vertices) == 6]
            assert len(primary) == 18
            for p in primary:
                for idx in p.vertices:
                    x, y, z = me.vertices[idx].co
                    normals[idx] = Vector((-x, 15.9, 5-z)).normalized()
        me.normals_split_custom_set_from_vertices(normals)
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        return o


def export(name):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=True,
                              export_vertex_color='ACTIVE', export_yup=True, export_apply=True, export_normals=True, export_materials='EXPORT')
    print('wrote', name)


def telescope():
    reset()
    b = Builder()
    white, steel, dark, black = mat('white', (0.65,0.7,0.73)), mat('steel', 0.48, 0.84, 0.29), mat('dark', (0.033,0.063,0.095), 0.48), mat('black', 0.012)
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
    # Rolled flanges, focus barrel, and serrated light baffles.
    alloy = mat('machined', 0.7, 0.93, 0.19)
    ochre = mat('safety', (0.94,0.32,0.024), 0.18)
    blue = mat('drive', (0.025,0.115,0.24), 0.32)
    for z in (ZT-0.04, ZT+0.72, 0.79, -1.2):
        b.drum(4.58, z, z+0.085, N, alloy, rin=4.18)
    for z in (7.83,8.32):
        b.drum(4.465,z,z+0.08,N,dark,rin=4.44)
    for z in (6.48,6.68,7.1,7.19,7.28,7.76,8.72,9.22):
        b.drum(0.69,z,z+0.052,48,alloy,rin=0.6)
    b.drum(0.635,6.6,7.06,48,blue)
    b.drum(0.7,6.38,6.48,48,black,rin=0.48)
    b.drum(0.64,-0.12,0.29,48,black,rin=0.55)
    for i in range(32):
        a = TAU*i/32
        def pt(r,z): return (r*math.cos(a),r*math.sin(a),z)
        rot = Matrix.Rotation(a,3,'Z')
        b.box(pt(4.345,0.904),(0.24,0.115,0.052),dark,rot)
        b.tube(pt(4.35,0.92),pt(4.35,0.98),0.043,alloy,6)
        b.box(pt(4.465,8.12),(0.06,0.065,0.64),steel,rot)
        b.tube(pt(7.37,-8),pt(7.37,-7.02),0.032,ochre)
        for z in (-7.02,-7.54):
            b.tube(pt(7.37,z),(7.37*math.cos(a+TAU/32),7.37*math.sin(a+TAU/32),z),0.035,ochre)
    b.drum(7.64,-8.75,-8.14,N,blue,rin=7.59)
    b.drum(7.94,-9.03,-8.96,N,ochre,rin=7.89)
    for s in (-1,1):
        b.disc_x(6.61*s,1.86,0.06,64,alloy)
        b.disc_x(6.65*s,1.63,0.06,64,blue)
        b.disc_x(7.39*s,0.86,0.12,48,dark)
        b.disc_x(7.47*s,0.64,0.085,48,alloy)
        for j in range(16):
            a = j*TAU/16
            b.tube((s*7.45,0.74*math.cos(a),0.74*math.sin(a)),(s*7.52,0.74*math.cos(a),0.74*math.sin(a)),0.058,steel,6)
        for i in range(-4,5):
            b.box((i*1.09,s*5.463,-0.45),(1.03,0.04,1.18),blue)
            b.box((s*5.463,i*1.09,-0.45),(0.04,1.03,1.18),blue)
            for z in (-0.92,0.02):
                b.box((i*1.09,s*5.50,z),(0.86,0.04,0.033),alloy)
        for y in (-1.66,1.66):
            b.box((s*6.95,y,-4.2),(1.02,0.24,7.45),blue)
        for j in range(11):
            b.box((s*6.95,-1.85,-7.4+j*0.45),(0.65,0.09,0.055),alloy)
        for x in (6.65,7.25):
            b.tube((s*x,-1.85,-7.6),(s*x,-1.85,-2.6),0.036,ochre)
        for x in (-1,1):
            b.box((x*4.88,s*4.88,0.43),(0.86,0.86,0.28),steel)
            b.tube((x*4.88,s*4.88,0.56),(x*3.43,s*3.43,0.47),0.11,blue)
            # Cable bundles follow the uprights into the upper drive housings.
            end = (x*4.0,s*1.68,ZT)
            b.box((end[0],end[1],ZT+0.24),(0.53,0.54,0.55),blue)
            for off in (-0.06,0.06):
                b.tube((x*3.49+off,s*3.58,0.53),(end[0]+off,s*1.86,ZT),0.042,black)
    b.obj('telescope8m')
    export('telescope8m')


def dish():
    # the base: pad, pedestal, azimuth housing, two yoke arms up to the elevation axis (x) at 7.0 m
    reset(); b = Builder()
    white, grey, dark = mat('white', 0.92), mat('grey', 0.35, 0.58, 0.34), mat('dark', 0.032)
    b.drum(1.8, 0.0, 0.5, 32, grey); b.drum(1.15, 0.5, 4.6, 32, white); b.drum(1.65, 4.6, 5.2, 32, grey)
    for s in (-1, 1): b.box((s * 1.6, 0, 6.2), (0.5, 1.5, 2.2), white)
    b.drum(1.68,4.62,4.82,48,dark,rin=1.61)
    for sg in (-1,1):
        b.disc_x(1.88*sg,0.56,0.18,32,grey,7)
        b.disc_x(1.99*sg,0.38,0.06,32,dark,7)
        b.box((0,sg*1.14,2.1),(0.85,0.12,2.6),grey)
    b.obj('dish_base'); export('dish_base')
    # the elevation part: axle, receiver cabin, reflector (vertex at 7.6 m) with a solid backing shell and rim (no
    # radial ribs: seen from behind they read as an umbrella's spokes), quadrupod, subreflector
    reset(); b = Builder()
    white, grey, dark, panel = mat('white', 0.92), mat('grey', 0.35, 0.58, 0.34), mat('dark', 0.032), mat('panel', 0.74)
    b.disc_x(0.0, 0.45, 2.7, 24, grey, cz=7.0)                                     # the elevation axle
    f, NR, NA, Z0, RM, TH = 4.2, 16, 96, 7.6, 6.0, 0.55                             # f/D = 0.35; the shell is 0.55 m deep
    P = lambda r, a, dz=0.0: (r * math.cos(a), r * math.sin(a), Z0 + r * r / (4 * f) + dz)
    for i in range(NR):
        r0, r1 = 1.0 + (RM - 1.0) * i / NR, 1.0 + (RM - 1.0) * (i + 1) / NR
        for j in range(NA):
            a0, a1 = TAU * j / NA, TAU * (j + 1) / NA
            b.quad([P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1)], white if (i//2 + j//4) % 2 else panel)      # panel rings show the curve
            b.quad([P(r0, a1, -TH), P(r1, a1, -TH), P(r1, a0, -TH), P(r0, a0, -TH)], grey)      # the backing shell
    for j in range(NA):                                                            # the rim band joining the two
        a0, a1 = TAU * j / NA, TAU * (j + 1) / NA
        b.quad([P(RM, a0), P(RM, a0, -TH), P(RM, a1, -TH), P(RM, a1)], grey)
    b.drum(1.3, Z0 - TH - 1.4, Z0 + 0.1, 32, white)                                # the receiver cabin behind the vertex
    for j in range(4):                                                             # the quadrupod and subreflector
        a = TAU * j / 4 + math.pi / 4
        b.tube((5.2 * math.cos(a), 5.2 * math.sin(a), Z0 + 27 / (4 * f)), (0.35 * math.cos(a), 0.35 * math.sin(a), Z0 + f - 0.5), 0.05, dark, 6)
    b.drum(0.55, Z0 + f - 0.55, Z0 + f - 0.3, 24, grey)
    b.drum(RM+0.035,Z0+RM**2/(4*f)-0.16,Z0+RM**2/(4*f),NA,white,rin=RM-0.02)
    b.drum(1.04,Z0+0.105,Z0+0.13,40,dark)
    b.drum(0.37,Z0+0.13,Z0+0.42,32,grey)
    for j in range(24):
        a = TAU*j/24
        b.tube(P(5.94,a,-TH),P(3.7,a,-TH-0.48),0.058,white)
        b.tube(P(3.7,a,-TH-0.48),P(5.94,a+TAU/24,-TH),0.058,white)
        b.tube(P(3.7,a,-TH-0.48),P(3.7,a+TAU/24,-TH-0.48),0.07,grey)
    b.obj('dish_el'); export('dish_el')


def rubin():
    reset(); b = Builder()
    white, silver, dark, black, rock = mat('white', 0.88), mat('silver', 0.68), mat('dark', 0.2), mat('black', 0.05), mat('rock', (0.3, 0.27, 0.24))
    zinc = mat('zinc', (0.49,0.53,0.59),0.68,0.32)
    glass = mat('window', (0.017,0.039,0.065),0.54,0.18)
    steel = mat('rib',0.38,0.88,0.24)
    dark = mat('slate',(0.043,0.055,0.07),0.32)
    black = mat('interior',0.009)
    # Broken rock below a level pad, extending under the service wing.
    rock = mat('rock',(0.12,0.098,0.085),0,0.94)
    def bank(j,k):
        a = TAU*(j%288)/288
        k /= 4
        r = 1 + 0.12*k + 0.038*math.sin(17*a+k) + 0.065*math.sin(5*a) + 0.017*math.sin(39*a+1.3*k) + 0.008*math.sin(100*a+5*k)
        return (15+42*r*math.cos(a), 30*r*math.sin(a), -k*(3.4+1.2*math.sin(6*a+k)))
    for j in range(288):
        b.poly([(15,0,0),bank(j,0),bank(j+1,0)],rock)
        for k in range(24):
            b.quad([bank(j,k),bank(j,k+1),bank(j+1,k+1),bank(j+1,k)],rock)
    b.drum(14.2,0,6,96,zinc)
    b.drum(15.0,6,14,96,white,rin=14.8)
    for h in (0.4,5.3,6,6.5,13.35,13.9):
        b.drum(15.32,h,h+0.23,96,steel,rin=14.1)
    R, SL, N = 15,0.32,96
    b.wall(R,14,24,N,zinc,a0=-math.pi/2+SL,a1=1.5*math.pi-SL)
    b.wall(14.8,14,24,N,black,a0=-math.pi/2+SL,a1=1.5*math.pi-SL,out=False)
    for j in range(24):
        a = TAU*(j+0.5)/24
        rot = Matrix.Rotation(a,3,'Z')
        def panel(r,z,d,w,h,m):
            b.box((r*math.cos(a),r*math.sin(a),z),(d,w,h),m,rot)
        panel(15.04,9.95,0.18,3.51,5.88,dark)
        for j0 in range(8): panel(15.19,7.49+0.7*j0,0.19,3.31,0.36,zinc)
        panel(14.22,2.75,0.12,3.2,1.7,glass)
        if math.sin(a)>-0.95:
            panel(15.04,19,0.21,0.18,10,steel)
            for h in (14.35,19.6,23.8): panel(15.08,h,0.21,3.92,0.13,silver)
    def roof(x,y): return 24+6*(1-(x*x+y*y)/225)
    for sg in (-1,1):
        for i in range(24):
            def edge(j,k):
                x=4.72+10.28*j/24
                y=math.sqrt(max(0,225-x*x))*(k/16-1)
                return (sg*x,y,roof(x,y))
            for k in range(32):
                pts=[edge(i,k),edge(i+1,k),edge(i+1,k+1),edge(i,k+1)]
                b.poly(list(dict.fromkeys(pts if sg>0 else pts[::-1])),zinc)
            if i%4==0:
                for k in range(32): b.tube(edge(i,k),edge(i,k+1),0.076,steel,6)
        for x in (4.8,8.25):
            y = math.sqrt(225-x*x)
            b.box((sg*x,-y,19),(0.46,0.61,10.6),white)
            for j in range(24):
                def rail(k):
                    yy = y*(k/12-1)
                    return (sg*x,yy,roof(x,yy)+0.28)
                b.tube(rail(j),rail(j+1),0.25,white)
        b.box((sg*6.5,-13.68,19.3),(3.0,0.4,10.6),zinc)
    b.box((0,14.1,21.1),(9.5,0.4,14.3),dark)
    b.drum(6,6,12,48,black)
    for j in range(12):
        a = TAU*j/12
        def truss(a,z): return (4.2*math.cos(a),-0.68*(z-12)+3.2*math.sin(a),z+2*math.sin(a))
        b.tube(truss(a,12),truss(a+0.27,21),0.19,steel)
        b.tube(truss(a,21),truss(a+TAU/12,21),0.28,white)
    b.tube((0,-5.6,20),(0,-7.1,22),1.4,dark,32)
    # Stepped service wing with recessed glazing, mullions and roof plant.
    b.box((31,3,6),(35,22,12),zinc)
    b.box((31,3,12.2),(36,23,0.45),white)
    b.box((31,-8.1,8.65),(34,0.26,3.4),glass)
    b.box((31,-8.1,5.6),(34,0.65,2.4),dark)
    for j in range(18):
        x = 14.25+j*1.96
        b.box((x,-8.34,8.7),(0.145,0.35,3.7),silver)
        b.box((x,-8.46,5.6),(1.53,0.1,1.46),glass)
        if j%3==0: b.box((x,3,13.4),(3,6,2),silver)
    b.box((25,-10,2.2),(18,5,4.4),white)
    for j in range(4): b.box((18+4.5*j,-12.56,1.9),(3.47,0.17,3.69),dark)
    for j in range(4):
        for h in range(7):
            b.box((18+4.5*j,-12.67,0.36+h*0.48),(3.35,0.08,0.39),steel)
    for j in range(17):
        b.box((14.9+1.95*j,-8.47,10.4),(1.86,0.65,0.15),steel)
        b.box((14.9+1.95*j,-8.47,7.0),(1.86,0.65,0.15),silver)
    # Parapet, roof service lines and recessed shades along the curtain wall.
    for y in (-8.35,14.35):
        b.box((31,y,12.68),(36,0.23,0.52),zinc)
        b.tube((13.2,y,12.99),(48.8,y,12.99),0.07,steel)
    for y in (-3.7,-4.3):
        b.tube((14.25,y,12.81),(44,y,12.81),0.14,steel)
    for j in range(17):
        for z in (9.42,9.86,10.3):
            b.box((15.23+1.96*j,-8.56,z),(1.82,0.59,0.105),zinc)
    for j in range(6):
        for h in range(4):
            b.box((14.25+5.88*j,-0.07,12.75+h*0.39),(2.9,0.32,0.18),dark)
    for y in (-14,-18):
        b.box((26,y,0.035),(29,0.11,0.04),white)
    b.obj('rubin'); export('rubin')


def jwst():
    reset()
    b = Builder()
    bus, panel = mat('bus', 0.55), mat('panel', (0.08, 0.12, 0.3))
    # the sunshield: five tensioned layers, the gaps opening toward the edges (the V-groove); the outline an elongated hexagon
    # Menzel et al. 2023 Fig. 7: fore/aft pallets on the long axis, port/starboard mid-booms.
    out = [(7.08, 0), (2.1, 10.6), (-2.1, 10.6), (-7.08, 0), (-2.1, -10.6), (2.1, -10.6)]
    rim = []
    for i in range(6):
        (x0, y0), (x1, y1) = out[i], out[(i + 1) % 6]
        rim += [(x0 + (x1 - x0) * j / 30, y0 + (y1 - y0) * j / 30) for j in range(30)]
    gold = mat('gold',(1.0,0.576,0.125),1,0.115)
    shield = mat('shield',(0.38,0.34,0.45),0.88,0.29)
    shield_top = mat('shield_top',(0.43,0.39,0.55),0.96,0.29)
    trim = mat('trim',0.57,0.9,0.22)
    black = mat('black',0.008)
    dark = mat('dark',0.033,0.56)
    for k in range(5):
        zc, ze = 0.2 + 0.16 * k, 0.2 + 0.42 * k
        m = shield_top if k == 4 else shield
        def film(i,j):
            x,y=rim[i%len(rim)]
            t=j/12
            sag=math.sin(math.pi*(i%30)/30)
            z = zc+(ze-zc)*t*t - 0.23*t*sag + 0.028*t*math.sin(2.9*i+0.7*j+k)
            return (x*t,y*t,z)
        for i in range(len(rim)):
            b.poly([film(i,0),film(i,1),film(i+1,1)],m)
            for j in range(1,12):
                b.quad([film(i,j),film(i,j+1),film(i+1,j+1),film(i+1,j)],m)
            b.tube(film(i,12),film(i+1,12),0.016,trim,5)
            if i%30==0 and k==4:
                x,y,_=film(i,12)
                b.tube((x,y,0.08),(x,y,ze+0.12),0.035,trim)
                b.tube((0,0,0.08),(x,y,0.08),0.052,dark)
    for s in (-1, 1):
        b.tube((0, 0, 0.1), (s * 7.08, 0, 0.1), 0.06, dark, 8)
        b.tube((-2.1,s*10.6,0.08),(2.1,s*10.6,0.08),0.065,trim)
    b.box((0, -10.98, 0.78), (2.6, 0.08, 1.6), shield, Matrix.Rotation(0.5, 3, 'X'))
    # the tower and the backplane, the primary's 18 segments in front of it, facing +y
    Y0, Z0, F = -1.2, 5.0, 1.32 + 0.025                  # the primary's vertex, its centre height, the segment pitch
    b.box((0, Y0 - 0.55, 1.4), (0.9, 0.9, 2.1), dark)
    b.box((0, Y0 - 0.55, Z0), (2.6, 0.7, 4.9), black)
    for s in (-1, 1): b.box((s * 1.94, Y0 - 0.5, Z0), (1.25, 0.55, 3.2), black)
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
        bevel = [p.lerp(Vector((cx,cy,cz)),0.019) + n*0.009 for p in top]
        b.poly(bevel,gold); b.poly(bot[::-1],black)
        b.tube((cx,cy-0.06,cz),(cx,Y0-0.86,cz),0.23,dark)
        for i in range(6):
            j=(i+1)%6
            b.quad([top[i],top[j],bevel[j],bevel[i]],gold)
            b.tube(bot[i],bot[j],0.027,black,6)
        for i in range(6):
            j = (i + 1) % 6; b.quad([top[i], top[j], bot[j], bot[i]], black)
    b.tube((0, Y0 + 0.05, Z0), (0, Y0 + 0.9, Z0), 0.33, black, 16)       # the aft optics in the empty centre
    # the secondary, 7 m in front, facing back, on three struts from the primary's edge
    SM = Vector((0, Y0 + 7.1, Z0))
    b.tube(SM + Vector((0, 0.15, 0)), SM - Vector((0, 0.05, 0)), 0.37, gold, 24)
    for (x, z) in [(0, 3.25), (-2.6, -1.9), (2.6, -1.9)]:
        b.tube((x, Y0 - 0.1, Z0 + z), SM + Vector((x * 0.08, 0.2, z * 0.08)), 0.061, black, 8)
    # under the sunshield: the bus, the solar array (aft) and the high-gain antenna
    b.box((0, -1.0, -0.8), (2.4, 2.4, 1.4), bus)
    b.box((0, -5.2, -1.2), (2.2, 6.1, 0.06), panel, Matrix.Rotation(0.12, 3, 'X'))
    b.tube((0.8, -0.2, -1.5), (0.8, -0.2, -2.2), 0.05, dark, 8); b.tube((0.8, -0.2, -2.2), (0.8, -0.3, -2.3), 0.32, bus, 20)
    b.tube(SM+Vector((0,0.16,0)),SM+Vector((0,0.24,0)),0.395,black,32)
    b.tube(SM+Vector((0,0.24,0)),SM+Vector((0,0.29,0)),0.22,trim,24)
    for z in (2.05,2.35,2.65):
        b.box((0,Y0-0.46,z),(1.35,1.15,0.14),trim)
    for sg in (-1,1):
        b.box((sg*1.24,-1,-0.85),(0.15,1.9,0.86),gold)
        b.tube((sg*1.5,Y0-0.57,3.6),(sg*0.55,-0.9,1.2),0.094,trim)
    assert len(cen)==18 and len(set(cen))==18
    b.obj('jwst')
    export('jwst')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    which = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
    if not which or 'telescope' in which: telescope()
    if not which or 'jwst' in which: jwst()
    if not which or 'dish' in which: dish()
    if not which or 'rubin' in which: rubin()
