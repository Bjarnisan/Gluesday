"""Renders a .grt scene with Mitsuba 3 (BSD-3 licence) on OptiX: the reference for the browser tracer.

    python mitsuba_render.py scene.grt out_folder --w 1500 --h 2100 --spp 16,256 [--variant cuda_ad_rgb] [--bounces 7]
                             [--lamp-norm on|off] [--shadow-mask] [--check]

Matched with the browser tracer: the sheets (positions, normals, textures), the paper's reflection, transmission and sheen
(netColor and metal included), the rectangle lamps, the lamps of the card's light rig (their own tempered falloff and disc
size), the room as a gradient or as nine spherical harmonics. NOT matched: the paper's fine relief and mottle (switch them
off in the browser for a comparison), nor any of RtMaterial's tooth, paper (fibre, mottle, flecks, crumple, cavity), print,
coat, flakeMm and film (film meshes are left out), and a see-through sheet is one surface here (its back face is left out, its back
COLOUR is kept: the underside reflects it). Light crosses such a sheet with the darker of its two colours, in either
direction: ink is passed once, whichever side the light comes from (the browser tracer takes the colour of the face it
enters, so light from below a printed piece is not filtered by the print there; --through entered does the same here,
which shows how much of a difference is that one choice).
--lamp-norm on (default) scales a disc lamp so that a flat white sheet at the card centre shows exactly the lamp's colour,
which is what the app says the number means; off takes the browser tracer's formula (1 to 2 % less for a large lamp).
--shadow-mask also writes shadow.f32: per pixel, the share of the lamps' direct light that arrives (1 = not shadowed).
--check renders a flat white sheet under this scene's lamps and room and compares it with the formulas.

Needs `pip install mitsuba numpy pillow` in its OWN environment, and an NVIDIA card for the cuda variants.
Writes <spp>spp.png, <spp>spp-denoised.png (OptiX denoiser, part of the graphics driver) and <spp>spp.f32 (linear rgb).
"""
import argparse
import json
import os
import time

ap = argparse.ArgumentParser()
ap.add_argument('scene')
ap.add_argument('out')
ap.add_argument('--w', type=int, default=1500)
ap.add_argument('--h', type=int, default=2100)
ap.add_argument('--spp', default='16,256')
ap.add_argument('--variant', default='cuda_ad_rgb')
ap.add_argument('--bounces', type=int, default=7)
ap.add_argument('--lamp-norm', choices=('on', 'off'), default='on')
ap.add_argument('--through', choices=('darker', 'entered'), default='darker')
ap.add_argument('--shadow-mask', action='store_true')
ap.add_argument('--check', action='store_true')
a = ap.parse_args()

t_import = time.perf_counter()
import drjit as dr
import mitsuba as mi
import numpy as np
from PIL import Image

mi.set_variant(a.variant)
from grt import drop_backs, env_radiance, faces_down, load, to_linear  # noqa: E402

os.makedirs(a.out, exist_ok=True)
t_import = time.perf_counter() - t_import


class Paper(mi.BSDF):
    """The paper of app/src/raytrace/shaders.ts, term for term (without the tooth)."""

    def __init__(self, props):
        mi.BSDF.__init__(self, props)
        self.col = props['col']
        self.tr = props.get('transmit', 0.0)
        self.a = props.get('alpha', 0.5)
        self.f0 = props.get('f0', 0.04)
        self.metal = props.get('metal', 0.0)
        # netColor: the colour is what a flat sheet looks like, sheen included, so the sheen's share is taken out
        self.net = props.get('net', 0.0) * self.f0 * (1 - self.metal) * min(1.0, max(0.35, 1.49 - 1.17 * props.get('rough', 0.5)))
        # the underside's own colour, when it differs from the face (see-through sheets only)
        self.back = None
        if props.get('back_r', -1.0) >= 0:
            c = np.minimum([props['back_r'], props['back_g'], props['back_b']], 0.97)
            self.back = np.maximum((c - self.net) / (1 - self.net), 0.15 * c)
        f = mi.BSDFFlags.FrontSide | mi.BSDFFlags.BackSide
        self.m_components = [mi.BSDFFlags.DiffuseReflection | f, mi.BSDFFlags.GlossyReflection | f, mi.BSDFFlags.DiffuseTransmission | f]
        self.m_flags = self.m_components[0] | self.m_components[1] | self.m_components[2]

    def rt(self, si, active):
        c = dr.minimum(self.col.eval(si, active), 0.97)
        if self.net > 0:
            c = dr.maximum((c - self.net) / (1 - self.net), 0.15 * c)
        t = self.tr * dr.sqrt(c)
        through = t
        if self.back is not None:
            b = mi.Color3f(*map(float, self.back))
            both = self.tr * dr.sqrt(dr.minimum(c, b))
            c = dr.select(si.wi.z < 0, b, c)
            through = self.tr * dr.sqrt(c)  # (each face's own reflectance, solved as for a sheet of that colour)
            t = through if a.through == 'entered' else both
        k = 1 + 0.8 * c
        r = (k - dr.sqrt(dr.maximum(0, k * k - 3.2 * (c - 0.8 * through * through)))) / 1.6
        f0 = self.f0 * (1 - self.metal) + c * self.metal
        return dr.maximum(c * 0.02, r) * (1 - self.metal), t * (1 - self.metal), mi.Color3f(f0)

    @staticmethod
    def fresnel(f0, c):  # Schlick with a weaker grazing value for a weak sheen (shaders.ts schlick)
        return f0 + (dr.minimum(1.0, f0 * 25) - f0) * (1 - c) ** 5

    def probs(self, r, t, cwi):
        lr, lt = dr.max(r[0]), dr.max(t)
        f = dr.max(self.fresnel(r[1], cwi))
        r = r[0]
        return dr.clip(f / dr.maximum(1e-9, f + lr), 0.05, 0.9), lt / dr.maximum(1e-9, lt + lr + f)

    def both(self, si, wo, active):
        flip = dr.select(si.wi.z < 0, -1.0, 1.0)
        wi = mi.Vector3f(si.wi.x, si.wi.y, si.wi.z * flip)
        o = mi.Vector3f(wo.x, wo.y, wo.z * flip)
        r, t, f0 = self.rt(si, active)
        cv = dr.maximum(1e-3, wi.z)
        ps, pt = self.probs((r, f0), t, cv)
        h = dr.normalize(wi + o)
        nh, vh = dr.maximum(0, h.z), dr.maximum(1e-4, dr.dot(wi, h))
        F = self.fresnel(f0, vh)
        a2 = self.a * self.a
        k = nh * nh * (a2 - 1) + 1
        D = a2 / (dr.pi * k * k)
        c = dr.maximum(0, o.z)
        V = 0.5 / dr.maximum(1e-6, c * dr.sqrt(cv * cv * (1 - a2) + a2) + cv * dr.sqrt(c * c * (1 - a2) + a2))
        up = o.z > 0
        val = dr.select(up, (r * ((1 - F) / dr.pi) + F * (D * V)) * c, t * (-o.z / dr.pi))
        pdf = dr.select(up, (1 - pt) * (ps * D * nh / (4 * vh) + (1 - ps) * c / dr.pi), pt * -o.z / dr.pi)
        return val & active, dr.select(active, pdf, 0)

    def sample(self, ctx, si, s1, s2, active=True):
        flip = dr.select(si.wi.z < 0, -1.0, 1.0)
        wi = mi.Vector3f(si.wi.x, si.wi.y, si.wi.z * flip)
        r, t, f0 = self.rt(si, active)
        ps, pt = self.probs((r, f0), t, dr.maximum(1e-3, wi.z))
        thru = s1 < pt
        spec = ~thru & ((s1 - pt) / dr.maximum(1e-6, 1 - pt) < ps)
        d = mi.warp.square_to_cosine_hemisphere(s2)
        c = dr.sqrt((1 - s2.x) / (1 + (self.a * self.a - 1) * s2.x))
        sn, cs = dr.sincos(2 * dr.pi * s2.y)
        q = dr.sqrt(dr.maximum(0, 1 - c * c))
        m = mi.Vector3f(q * cs, q * sn, c)
        o = dr.select(spec, 2 * dr.dot(wi, m) * m - wi, d)
        o = dr.select(thru, mi.Vector3f(d.x, d.y, -d.z), o)
        wo = mi.Vector3f(o.x, o.y, o.z * flip)
        val, pdf = self.both(si, wo, active)
        bs = mi.BSDFSample3f()
        bs.wo, bs.pdf, bs.eta = wo, pdf, 1.0
        bs.sampled_type = dr.select(thru, mi.UInt32(+mi.BSDFFlags.DiffuseTransmission), dr.select(spec, mi.UInt32(+mi.BSDFFlags.GlossyReflection), mi.UInt32(+mi.BSDFFlags.DiffuseReflection)))
        bs.sampled_component = 0
        ok = active & (pdf > 1e-8)
        return bs, dr.select(ok, val / dr.maximum(pdf, 1e-8), 0)

    def eval(self, ctx, si, wo, active=True):
        return self.both(si, wo, active)[0]

    def pdf(self, ctx, si, wo, active=True):
        return self.both(si, wo, active)[1]

    def eval_pdf(self, ctx, si, wo, active=True):
        return self.both(si, wo, active)

    def traverse(self, cb):
        cb.put('col', self.col, mi.ParamFlags.Differentiable)

    def to_string(self):
        return 'Paper[]'


mi.register_bsdf('paper', Paper)


class RigLamp(mi.Emitter):
    """A lamp of the card's light rig (three/scene3d AreaLight3D, irradianceAt): a disc that always faces the point it lights,
    with the app's own softened falloff instead of the inverse square. No ray can hit it: it is only sampled (a delta lamp)."""

    def __init__(self, props, lamp, norm):
        mi.Emitter.__init__(self, props)
        self.l, self.norm = lamp, norm
        self.m_flags = +mi.EmitterFlags.DeltaPosition
        self.m_needs_sample_2 = True

    def towards(self, p, sample):
        """Direction and distance to one point of the disc, and the light it brings (times pi: Mitsuba's surfaces divide by it)."""
        l, f = self.l, self.l['falloff']
        finite = l['position'] is not None
        axis = mi.Vector3f(*map(float, l['direction']))
        flat = 1.0
        if finite:
            q = mi.Point3f(*map(float, l['position'])) - p
            d2 = dr.squared_norm(q)
            axis = q / dr.sqrt(d2)
            if f:
                flat = (dr.maximum(1e-3, axis.z) / max(1e-3, float(l['direction'][2])) * f['d2a2'] / (d2 + f['a2'])) ** f['tau']
        r = float(l['radius']) * dr.sqrt(sample.x)
        sn, cs = dr.sincos(2 * dr.pi * sample.y)
        s, t = mi.coordinate_system(axis)
        disc = s * (r * cs) + t * (r * sn)
        far = dr.norm(q) if finite else 1.0  # at infinity radius = sine of the half-angle, on a unit sphere
        v = axis * far + disc
        dist = dr.norm(v)
        mean_cos = 1.0
        if self.norm and l['radius'] > 0:  # average of cos(angle to the lamp's middle) over the disc
            R2 = float(l['radius']) ** 2
            mean_cos = 2 * far * (dr.sqrt(far * far + R2) - far) / R2
        gain = flat * dr.pi / (dr.maximum(0.05, axis.z) * mean_cos)
        return v / dist, dist if finite else dist * 1e5, mi.Color3f(*map(float, l['color'])) * gain

    def sample_direction(self, it, sample, active=True):
        d, dist, value = self.towards(it.p, sample)
        ds = mi.DirectionSample3f()
        ds.p, ds.n, ds.uv, ds.time = it.p + d * dist, -d, sample, it.time
        ds.d, ds.dist, ds.pdf, ds.delta = d, dist, 1.0, True
        ds.emitter = mi.EmitterPtr(self)
        return ds, value & active

    def pdf_direction(self, it, ds, active=True):
        return mi.Float(0)

    def eval_direction(self, it, ds, active=True):
        return mi.Color3f(0)

    def eval(self, si, active=True):
        return mi.Color3f(0)

    def bbox(self):
        return mi.ScalarBoundingBox3f()

    def to_string(self):
        return 'RigLamp[]'

t0 = time.perf_counter()
sc = load(a.scene)
d = {'type': 'scene', 'integrator': {'type': 'aov', 'aovs': 'alb:albedo,nn:sh_normal', 'img': {'type': 'path', 'max_depth': a.bounces + 1, 'rr_depth': 4}}}
for k, m in enumerate(sc['materials']):
    if m.get('texture') is None:
        col = {'type': 'bitmap', 'bitmap': mi.Bitmap(np.full((1, 1, 3), m['color'], np.float32)), 'raw': True}
    else:
        t = to_linear(sc['textures'][m['texture']]['data'][..., :3]) * np.array(m['color'], np.float32)
        col = {'type': 'bitmap', 'bitmap': mi.Bitmap(t.astype(np.float32)), 'raw': True, 'wrap_mode': 'clamp'}
    d[f'm{k}'] = {'type': 'paper', 'col': col, 'transmit': m['transmit'], 'alpha': max(0.02, m['roughness']), 'f0': m['f0'], 'id': f'm{k}',
                  'rough': m['roughness'], 'metal': m.get('metal') or 0.0, 'net': 1.0 if m.get('netColor') else 0.0}
# the back face of every see-through sheet (same vertices, facing down) hands its colour to the front
for m in sc['meshes']:
    if sc['materials'][m['material']]['transmit'] <= 0 or faces_down(m):
        continue
    for o in sc['meshes']:
        if o is not m and faces_down(o) and np.array_equal(o['positions'], m['positions']):
            back = sc['materials'][o['material']]
            if back.get('texture') is None:
                d[f"m{m['material']}"].update({f'back_{n}': float(back['color'][i]) for i, n in enumerate('rgb')})
v = sc['view']
cx, cy = v['x'] + v['width'] / 2, -(v['y'] + v['height'] / 2)
film = {'type': 'hdrfilm', 'width': a.w, 'height': a.h, 'pixel_format': 'rgb', 'component_format': 'float32', 'rfilter': {'type': 'tent', 'radius': 1.0}}
T = mi.ScalarTransform4f
if sc['cameraHeightMm'] > 0:
    H = sc['cameraHeightMm']
    d['cam'] = {'type': 'perspective', 'fov_axis': 'x', 'fov': float(np.degrees(2 * np.arctan(v['width'] / 2 / H))), 'near_clip': 1.0, 'far_clip': 1e5,
                'to_world': T().look_at(origin=[cx, cy, H], target=[cx, cy, 0], up=[0, 1, 0]), 'film': film, 'sampler': {'type': 'independent'}}
else:
    d['cam'] = {'type': 'orthographic', 'near_clip': 1.0, 'far_clip': 1e5, 'film': film, 'sampler': {'type': 'independent'},
                'to_world': T().look_at(origin=[cx, cy, 300], target=[cx, cy, 0], up=[0, 1, 0]) @ T().scale([v['width'] / 2, v['width'] / 2, 1])}
for k, l in enumerate(sc['lights']):
    M = np.eye(4)
    u, w = l['u'], l['v']
    if np.dot(np.cross(u, w), l['dir']) < 0:
        u = -u
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = u, w, l['dir'], l['center']
    d[f'l{k}'] = {'type': 'rectangle', 'to_world': T(M), 'e': {'type': 'area', 'radiance': {'type': 'rgb', 'value': l['radiance']}}}
for k, l in enumerate(sc['rigLights']):
    mi.register_emitter(f'riglamp{k}', lambda props, l=l: RigLamp(props, l, a.lamp_norm == 'on'))
    d[f'r{k}'] = {'type': f'riglamp{k}'}
eh, ew = 256, 512
th = (np.arange(eh) + 0.5) / eh * np.pi
ph = (np.arange(ew) + 0.5) / ew * 2 * np.pi
if not sc['env'].get('side') and not sc['env'].get('sh'):  # the room only depends on the height, so any turn about z is right
    y = np.cos(th)[:, None].repeat(ew, 1)
    env = env_radiance(sc['env'], np.stack([np.zeros_like(y), np.zeros_like(y), y], -1))
else:  # Mitsuba's envmap: up = +y, direction (sin phi sin theta, cos theta, -cos phi sin theta); turned so that y becomes z
    s = np.sin(th)[:, None]
    env = env_radiance(sc['env'], np.stack([np.sin(ph)[None] * s, np.cos(ph)[None] * s, np.cos(th)[:, None].repeat(ew, 1)], -1))
d['env'] = {'type': 'envmap', 'bitmap': mi.Bitmap(env), 'to_world': T().rotate([1, 0, 0], 90)}
if a.check:  # nothing but a flat white sheet
    wide, high = 3 * v['width'], 3 * v['height']
    d['white'] = {'type': 'rectangle', 'to_world': T().translate([cx, cy, 0]).scale([wide / 2, high / 2, 1]),
                  'bsdf': {'type': 'diffuse', 'reflectance': {'type': 'rgb', 'value': 1.0}}}
# painted films (glue, glitter, tape) are not drawn here: as sheets they would be opaque, so they are left out, and said
films = sum('film' in sc['materials'][m['material']] and sc['materials'][m['material']]['film'] is not None for m in sc['meshes'])
if films:
    print(json.dumps({'leftOut': 'meshes with a painted film material', 'count': films}), flush=True)
for k, m in enumerate([] if a.check else [m for m in drop_backs(sc) if not sc['materials'][m['material']].get('film')]):
    p = mi.Properties()
    p['mesh_bsdf'] = mi.load_dict(d[f"m{m['material']}"])
    me = mi.Mesh(f'mesh{k}', len(m['positions']), len(m['indices']), has_vertex_normals=True, has_vertex_texcoords=m['uvs'] is not None, props=p)
    q = mi.traverse(me)
    q['vertex_positions'] = m['positions'].ravel()
    q['vertex_normals'] = m['normals'].ravel()
    q['faces'] = m['indices'].ravel()
    if m['uvs'] is not None:
        q['vertex_texcoords'] = m['uvs'].ravel()
    q.update()
    d[f'mesh{k}'] = me
for k in range(len(sc['materials'])):
    del d[f'm{k}']
scene = mi.load_dict(d)
dr.eval()
dr.sync_thread()
load_s = time.perf_counter() - t0
print(json.dumps({'mitsuba': mi.__version__, 'variant': a.variant, 'importS': round(t_import, 2), 'sceneS': round(load_s, 2)}), flush=True)


def srgb(x):
    x = np.clip(x, 0, 1)
    return (np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055) * 255 + 0.5).astype(np.uint8)


def flat_white(p):
    """What the formulas say a flat white sheet shows at p (mm, y up): scene3d's irradianceAt of every lamp plus ambientAt."""
    total = env_radiance({**sc['env'], 'sh': None, 'horizon': [0, 0, 0], 'zenith': [0, 0, 0], 'side': None}, np.array([0, 0, 1.0])) * 0
    if sc['env'].get('sh'):
        x = env_radiance(sc['env'], np.array([0, 0, 1.0]))  # radiance, not yet what a sheet receives
        n = 256
        s2, ph = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(2 * n) + 0.5) / n * np.pi, indexing='ij')
        dirs = np.stack([np.sqrt(s2) * np.cos(ph), np.sqrt(s2) * np.sin(ph), np.sqrt(1 - s2)], -1)
        total = env_radiance(sc['env'], dirs).reshape(-1, 3).mean(0)
    for l in sc['rigLights']:
        axis, flat, f = l['direction'], 1.0, l['falloff']
        if l['position'] is not None:
            q = l['position'] - p
            axis = q / np.linalg.norm(q)
            if f:
                flat = (max(1e-3, axis[2]) / max(1e-3, l['direction'][2]) * f['d2a2'] / (q @ q + f['a2'])) ** f['tau']
        total = total + np.array(l['color']) * max(0, axis[2]) / max(0.05, axis[2]) * flat
    return total


if a.check:
    im = np.array(mi.render(scene, spp=1024, seed=1))[:, :, :3]
    worst = 0.0
    for fx, fy in ((0.5, 0.5), (0.1, 0.1), (0.9, 0.9)):
        r = max(2, a.w // 30)
        px, py = int(fx * a.w), int(fy * a.h)
        got = im[py - r:py + r, px - r:px + r].reshape(-1, 3).mean(0)
        want = flat_white(np.array([v['x'] + fx * v['width'], -(v['y'] + fy * v['height']), 0.0]))
        worst = max(worst, float(np.abs(got / want - 1).max()))
        print(json.dumps({'at': [fx, fy], 'rendered': got.round(4).tolist(), 'formula': np.round(want, 4).tolist()}))
    print(json.dumps({'check': 'flat white sheet', 'lampNorm': a.lamp_norm, 'worstRelativeDifference': round(worst, 4)}))
    raise SystemExit(0)

if a.shadow_mask:
    t0 = time.perf_counter()
    jj, ii = np.meshgrid(np.arange(a.h), np.arange(a.w), indexing='ij')
    ox = mi.Float((v['x'] + (ii.ravel() + 0.5) / a.w * v['width']).astype(np.float32))
    oy = mi.Float((-(v['y'] + (jj.ravel() + 0.5) / a.h * v['height'])).astype(np.float32))
    ray = mi.Ray3f(mi.Point3f(ox, oy, mi.Float(300.0)), mi.Vector3f(0, 0, -1))
    si = scene.ray_intersect(ray)
    n = dr.select(si.sh_frame.n.z < 0, -si.sh_frame.n, si.sh_frame.n)
    lamps = [RigLamp(mi.Properties(), l, False) for l in sc['rigLights']]
    N = 8
    top, bottom = mi.Float(0), mi.Float(0)
    for lamp in lamps:
        for i in range(N * N):
            u = mi.Point2f((i % N + 0.5) / N, (i // N + 0.5) / N)
            d_, dist, value = lamp.towards(si.p, u)
            w = 0.2126 * value.x + 0.7152 * value.y + 0.0722 * value.z
            seen = ~scene.ray_test(si.spawn_ray_to(si.p + d_ * dist))
            top += dr.select(seen, w * dr.maximum(0, dr.dot(n, d_)), 0)
            bottom += w * dr.maximum(0, d_.z)
            dr.eval(top, bottom)
    lit = np.where(np.array(si.is_valid()), np.array(top) / np.maximum(1e-9, np.array(bottom)), 1.0)
    np.clip(lit, 0, 1).astype(np.float32).reshape(a.h, a.w).tofile(os.path.join(a.out, 'shadow.f32'))
    print(json.dumps({'shadowMaskS': round(time.perf_counter() - t0, 1)}), flush=True)


ref = None
rows = []
den = None
for spp in map(int, a.spp.split(',')):
    t0 = time.perf_counter()
    parts, left = [], spp
    acc = None
    while left:  # in passes of 64: one huge wavefront would not fit the card's memory
        n = min(64, left)
        im = mi.render(scene, spp=n, seed=(sc['seed'] * 1000 + left) % 2**31)
        acc = im * n if acc is None else acc + im * n
        dr.eval(acc)
        left -= n
    acc = acc / spp
    dr.eval(acc)
    dr.sync_thread()
    secs = time.perf_counter() - t0
    t0 = time.perf_counter()
    row = {'spp': spp, 'seconds': round(secs, 2)}
    rgb = np.array(acc[:, :, :3]) * sc['exposure']
    if a.variant.startswith('cuda'):
        t0 = time.perf_counter()
        den = den or mi.OptixDenoiser(input_size=[a.w, a.h], albedo=True, normals=True)
        dn = den(acc[:, :, :3], albedo=acc[:, :, 3:6], normals=acc[:, :, 6:9])
        dr.eval(dn)
        dr.sync_thread()
        row['denoiseMs'] = round((time.perf_counter() - t0) * 1000)
        dn = np.array(dn) * sc['exposure']
        Image.fromarray(srgb(dn)).save(os.path.join(a.out, f'{spp}spp-denoised.png'))
        row['_d'] = srgb(dn)
    Image.fromarray(srgb(rgb)).save(os.path.join(a.out, f'{spp}spp.png'))
    rgb.astype(np.float32).tofile(os.path.join(a.out, f'{spp}spp.f32'))
    row['_r'] = srgb(rgb)
    rows.append(row)
ref = rows[-1]['_r'].astype(float)
for r in rows:
    r['noise'] = round(float(np.sqrt(((r.pop('_r') - ref) ** 2).mean())), 2)
    if '_d' in r:
        r['noiseDenoised'] = round(float(np.sqrt(((r.pop('_d') - ref) ** 2).mean())), 2)
    print(json.dumps(r), flush=True)
