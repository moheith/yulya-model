"""Phase 3 Geometry Utilities: clean quad-dominant bmesh generators for anime hair ribbons,
surface-conformed straps, beveled buckles, faceted gems, and draped metallic chains."""
import math
import bmesh
from mathutils import Vector, Matrix


def _ortho_frame(tangent: Vector, up_hint: Vector = Vector((0, 0, 1))):
    t = tangent.normalized()
    if abs(t.dot(up_hint)) > 0.96:
        up_hint = Vector((0, -1, 0))
    right = t.cross(up_hint).normalized()
    up = right.cross(t).normalized()
    return right, up, t


def add_hair_ribbon(bm, pts, widths, thicknesses, rolls=None, mat_idx=0, uv_layer=None, u_range=(0.0, 1.0)):
    """Build a smooth, watertight, volumetric lenticular/diamond cross-section anime hair strand.
    6 vertices per cross-section ring (left edge, top-left ridge, top-right ridge, right edge, bottom-right, bottom-left)
    with clean root-to-tip UV V = 0..1 and cleanly pinched/capped root & tip!"""
    n = len(pts)
    assert n >= 3
    if rolls is None:
        rolls = [0.0] * n

    # 6-point cross-section (unit width in X, unit thickness in Z) - lush faceted anime crescent/diamond
    profile = [
        (-1.0,  0.00),  # 0: left blade edge
        (-0.42, 0.88),  # 1: top-left ridge
        ( 0.42, 0.88),  # 2: top-right ridge
        ( 1.0,  0.00),  # 3: right blade edge
        ( 0.45,-0.55),  # 4: bottom-right
        (-0.45,-0.55),  # 5: bottom-left
    ]
    k = len(profile)
    rings = []
    for i in range(n):
        p = Vector(pts[i])
        if i == 0:
            tang = Vector(pts[1]) - p
        elif i == n - 1:
            tang = p - Vector(pts[n - 2])
        else:
            tang = Vector(pts[i + 1]) - Vector(pts[i - 1])
        if tang.length < 1e-6:
            tang = Vector((0, 0, -1))
        # Choose outward-facing up_hint so ribbon's convex ridge faces outward from head center (0, 0.02, 1.56)
        out_dir = (p - Vector((0.0, 0.02, 1.54)))
        if out_dir.length < 1e-4:
            out_dir = Vector((0, -1, 0))
        out_dir.normalize()
        # Project out_dir perpendicular to tang
        up_vec = out_dir - tang.normalized() * out_dir.dot(tang.normalized())
        if up_vec.length < 1e-4:
            right, up_vec, _ = _ortho_frame(tang)
        else:
            up_vec.normalize()
            right = tang.normalized().cross(up_vec).normalized()
        # Apply roll around tangent
        if abs(rolls[i]) > 1e-5:
            c, s = math.cos(rolls[i]), math.sin(rolls[i])
            r2 = right * c + up_vec * s
            u2 = -right * s + up_vec * c
            right, up_vec = r2, u2

        w = widths[i] * 0.5
        th = thicknesses[i] * 0.5
        ring = []
        for px, pz in profile:
            v = bm.verts.new(p + right * (px * w) + up_vec * (pz * th))
            ring.append(v)
        rings.append(ring)

    # Connect rings with clean quads + root-to-tip UVs
    u0, u1 = u_range
    for i in range(n - 1):
        v_a = i / (n - 1)
        v_b = (i + 1) / (n - 1)
        r0, r1 = rings[i], rings[i + 1]
        for j in range(k):
            jn = (j + 1) % k
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                f.material_index = mat_idx
                f.smooth = True
                if uv_layer is not None:
                    ua = u0 + (u1 - u0) * (j / k)
                    ub = u0 + (u1 - u0) * ((j + 1) / k)
                    uvs = [(ua, v_a), (ub, v_a), (ub, v_b), (ua, v_b)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[uv_layer].uv = uv
            except ValueError:
                pass

    # Cap root & tip cleanly with quads/tris so hair strand is watertight!
    # Root cap
    v_root = bm.verts.new(Vector(pts[0]))
    for j in range(k):
        jn = (j + 1) % k
        try:
            f = bm.faces.new((v_root, rings[0][jn], rings[0][j]))
            f.material_index = mat_idx
            f.smooth = True
        except ValueError:
            pass
    # Tip cap (tapered point slightly beyond last ring)
    tip_dir = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
    v_tip = bm.verts.new(Vector(pts[-1]) + tip_dir * max(0.003, widths[-1] * 0.35))
    for j in range(k):
        jn = (j + 1) % k
        try:
            f = bm.faces.new((rings[-1][j], rings[-1][jn], v_tip))
            f.material_index = mat_idx
            f.smooth = True
        except ValueError:
            pass


def project_to_body(bvh, pt: Vector, clearance: float = 0.004, fallback_normal=None):
    """Snap a 3D point onto Base_Body surface + outward clearance along surface normal."""
    loc, normal, idx, dist = bvh.find_nearest(pt)
    if loc is None:
        n = fallback_normal.normalized() if fallback_normal else Vector((0, -1, 0))
        return pt + n * clearance, n
    if normal.length < 1e-6:
        normal = fallback_normal.normalized() if fallback_normal else Vector((0, -1, 0))
    return loc + normal.normalized() * clearance, normal.normalized()


def add_surface_strap(bm, bvh, pts, width=0.014, thickness=0.0035, clearance=0.004, closed=False, mat_idx=0, uv_layer=None, u_offset=0.0, lock_x_zero=False):
    """Create a solid rectangular beveled strap hugging Base_Body cleanly at exact clearance."""
    snapped = []
    normals = []
    for p in pts:
        sp, sn = project_to_body(bvh, Vector(p), clearance=clearance)
        if lock_x_zero:
            sp.x = 0.0
            sn = Vector((0.0, sn.y, sn.z))
            if sn.length < 1e-4:
                sn = Vector((0.0, -1.0, 0.0))
            sn.normalize()
        snapped.append(sp)
        normals.append(sn)

    n = len(snapped)
    rings = []
    # 4-corner solid rectangular strap profile (inner-left, outer-left, outer-right, inner-right)
    hw = width * 0.5
    ht = thickness
    for i in range(n):
        p = snapped[i]
        nrm = normals[i]
        if closed:
            tang = snapped[(i + 1) % n] - snapped[(i - 1) % n]
        elif i == 0:
            tang = snapped[1] - p
        elif i == n - 1:
            tang = p - snapped[n - 2]
        else:
            tang = snapped[i + 1] - snapped[i - 1]
        if tang.length < 1e-6:
            tang = Vector((1, 0, 0))
        tang.normalize()
        side = nrm.cross(tang)
        if side.length < 1e-6:
            side = Vector((1, 0, 0))
        side.normalize()
        # Re-orthogonalize normal
        nrm2 = tang.cross(side).normalized()
        if nrm2.dot(nrm) < 0:
            nrm2 = -nrm2
        v0 = bm.verts.new(p - side * hw)
        v1 = bm.verts.new(p - side * hw + nrm2 * ht)
        v2 = bm.verts.new(p + side * hw + nrm2 * ht)
        v3 = bm.verts.new(p + side * hw)
        rings.append((v0, v1, v2, v3))

    seg_count = n if closed else n - 1
    for i in range(seg_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for j in range(4):
            jn = (j + 1) % 4
            try:
                f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                f.material_index = mat_idx
                f.smooth = True
                if uv_layer is not None:
                    va = i / max(1, seg_count)
                    vb = (i + 1) / max(1, seg_count)
                    for loop, uv in zip(f.loops, [(u_offset, va), (u_offset + 0.05, va), (u_offset + 0.05, vb), (u_offset, vb)]):
                        loop[uv_layer].uv = uv
            except ValueError:
                pass
    if not closed:
        try:
            f0 = bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
            f0.material_index = mat_idx
            f1 = bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))
            f1.material_index = mat_idx
        except ValueError:
            pass
    return snapped, normals


def add_box_oriented(bm, center: Vector, right: Vector, up: Vector, normal: Vector, sx, sy, sz, mat_idx=0):
    """Add a clean solid box centered at `center` oriented along (right, up, normal)."""
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    corners = [
        center + right * (ax * hx) + up * (ay * hy) + normal * (az * hz)
        for az in (-1, 1) for ay in (-1, 1) for ax in (-1, 1)
    ]
    vs = [bm.verts.new(c) for c in corners]
    # 6 outward faces
    faces_idx = [
        (0, 2, 3, 1),  # -normal
        (4, 5, 7, 6),  # +normal
        (0, 1, 5, 4),  # -up
        (2, 6, 7, 3),  # +up
        (0, 4, 6, 2),  # -right
        (1, 3, 7, 5),  # +right
    ]
    for fi in faces_idx:
        try:
            f = bm.faces.new([vs[k] for k in fi])
            f.material_index = mat_idx
            f.smooth = False
        except ValueError:
            pass


def add_buckle(bm, center: Vector, normal: Vector, strap_dir: Vector, width=0.020, height=0.016, bar_t=0.0032, depth=0.0045, mat_idx=0):
    """Add a crisp hollow rectangular silver buckle frame + center prong."""
    n = normal.normalized()
    u = strap_dir.normalized()
    r = u.cross(n)
    if r.length < 1e-6:
        r = Vector((1, 0, 0))
    r.normalize()
    u = n.cross(r).normalized()
    # 4 outer frame bars + center pin
    c_out = center + n * (depth * 0.5)
    add_box_oriented(bm, c_out + u * (height * 0.5 - bar_t * 0.5), r, u, n, width, bar_t, depth, mat_idx)
    add_box_oriented(bm, c_out - u * (height * 0.5 - bar_t * 0.5), r, u, n, width, bar_t, depth, mat_idx)
    add_box_oriented(bm, c_out - r * (width * 0.5 - bar_t * 0.5), r, u, n, bar_t, height - bar_t * 1.5, depth, mat_idx)
    add_box_oriented(bm, c_out + r * (width * 0.5 - bar_t * 0.5), r, u, n, bar_t, height - bar_t * 1.5, depth, mat_idx)
    # Center bar + prong
    add_box_oriented(bm, c_out, r, u, n, bar_t * 0.75, height - bar_t, depth * 0.8, mat_idx)


def add_torus_ring(bm, center: Vector, normal: Vector, major_r=0.010, minor_r=0.0022, maj_seg=18, min_seg=8, mat_idx=0):
    """Add a clean solid metallic O-ring / hair cuff."""
    n = normal.normalized()
    up_hint = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    r1 = n.cross(up_hint).normalized()
    r2 = n.cross(r1).normalized()
    rings = []
    for i in range(maj_seg):
        a = 2 * math.pi * i / maj_seg
        ca, sa = math.cos(a), math.sin(a)
        rad = r1 * ca + r2 * sa
        rc = center + rad * major_r
        ring = []
        for j in range(min_seg):
            b = 2 * math.pi * j / min_seg
            p = rc + rad * (math.cos(b) * minor_r) + n * (math.sin(b) * minor_r)
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(maj_seg):
        r0 = rings[i]
        rn = rings[(i + 1) % maj_seg]
        for j in range(min_seg):
            jn = (j + 1) % min_seg
            try:
                f = bm.faces.new((r0[j], r0[jn], rn[jn], rn[j]))
                f.material_index = mat_idx
                f.smooth = True
            except ValueError:
                pass


def add_faceted_diamond(bm, center: Vector, rx=0.009, ry=0.006, rz=0.018, mat_idx=0):
    """Crisp faceted amethyst diamond crystal (elongated bipyramid with girdle facets)."""
    top = bm.verts.new(center + Vector((0, 0, rz)))
    bot = bm.verts.new(center + Vector((0, 0, -rz)))
    n = 6
    ring = []
    for i in range(n):
        a = 2 * math.pi * i / n
        ring.append(bm.verts.new(center + Vector((math.cos(a) * rx, math.sin(a) * ry, 0.0))))
    for i in range(n):
        inext = (i + 1) % n
        f1 = bm.faces.new((ring[i], ring[inext], top))
        f2 = bm.faces.new((ring[inext], ring[i], bot))
        f1.material_index = mat_idx; f1.smooth = False
        f2.material_index = mat_idx; f2.smooth = False


def add_faceted_heart_crystal(bm, center: Vector, scale=0.022, mat_idx_gem=0, mat_idx_bezel=1):
    """Sculpted faceted purple heart crystal facing -Y with a thin beveled silver bezel rim."""
    n = 20
    front_pts, back_pts = [], []
    bez_in_f, bez_in_b = [], []
    bezel_front, bezel_back = [], []
    for i in range(n):
        t = 2 * math.pi * i / n
        hx = 16.0 * (math.sin(t) ** 3) / 16.0
        hz = (13.0 * math.cos(t) - 5.0 * math.cos(2*t) - 2.0 * math.cos(3*t) - math.cos(4*t)) / 16.0
        p_edge = center + Vector((hx * scale, 0.0, hz * scale))
        front_pts.append(bm.verts.new(p_edge + Vector((0, -scale * 0.25, 0))))
        back_pts.append(bm.verts.new(p_edge + Vector((0, scale * 0.20, 0))))
        # Independent watertight bezel tube around crystal (0 non-manifold edges!)
        p_bi = center + Vector((hx * scale * 0.99, 0.0, hz * scale * 0.99))
        p_bo = center + Vector((hx * scale * 1.16, 0.0, hz * scale * 1.16))
        bez_in_f.append(bm.verts.new(p_bi + Vector((0, -scale * 0.16, 0))))
        bez_in_b.append(bm.verts.new(p_bi + Vector((0, scale * 0.24, 0))))
        bezel_front.append(bm.verts.new(p_bo + Vector((0, -scale * 0.16, 0))))
        bezel_back.append(bm.verts.new(p_bo + Vector((0, scale * 0.24, 0))))

    apex_f = bm.verts.new(center + Vector((0, -scale * 0.58, scale * 0.05)))
    apex_b = bm.verts.new(center + Vector((0, scale * 0.30, 0.0)))
    for i in range(n):
        inext = (i + 1) % n
        for tri, mi in [
            ((front_pts[i], front_pts[inext], apex_f), mat_idx_gem),
            ((back_pts[inext], back_pts[i], apex_b), mat_idx_gem),
        ]:
            try:
                f = bm.faces.new(tri); f.material_index = mi; f.smooth = False
            except ValueError:
                pass
        for quad, mi in [
            ((front_pts[inext], front_pts[i], back_pts[i], back_pts[inext]), mat_idx_gem),
            ((bezel_front[i], bezel_front[inext], bezel_back[inext], bezel_back[i]), mat_idx_bezel),
            ((bez_in_b[i], bez_in_b[inext], bez_in_f[inext], bez_in_f[i]), mat_idx_bezel),
            ((bez_in_f[i], bezel_front[i], bezel_front[inext], bez_in_f[inext]), mat_idx_bezel),
            ((bezel_back[inext], bez_in_b[inext], bez_in_b[i], bezel_back[i]), mat_idx_bezel),
        ]:
            try:
                f = bm.faces.new(quad); f.material_index = mi; f.smooth = False
            except ValueError:
                pass


def add_chain_curve(bm, pts, link_r=0.0045, wire_r=0.0014, mat_idx=0):
    """Build real interlocked alternating metallic chain links along a 3D curve (game-ready poly budget)."""
    dists = [0.0]
    for i in range(1, len(pts)):
        dists.append(dists[-1] + (Vector(pts[i]) - Vector(pts[i-1])).length)
    total = dists[-1]
    step = link_r * 2.25
    n_links = max(4, int(total / step))

    def sample(s):
        for i in range(1, len(dists)):
            if dists[i] >= s:
                t = (s - dists[i-1]) / max(1e-6, dists[i] - dists[i-1])
                return Vector(pts[i-1]).lerp(Vector(pts[i]), t)
        return Vector(pts[-1])

    for k in range(n_links):
        s = (k + 0.5) / n_links * total
        c = sample(s)
        p_prev = sample(max(0.0, s - 0.003))
        p_next = sample(min(total, s + 0.003))
        tang = (p_next - p_prev).normalized()
        r1, r2, _ = _ortho_frame(tang)
        nrm = r1 if (k % 2 == 0) else r2
        add_torus_ring(bm, c, nrm, major_r=link_r, minor_r=wire_r, maj_seg=5, min_seg=4, mat_idx=mat_idx)
