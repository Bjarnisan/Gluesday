"""Renders a .grt scene with Mitsuba 3 (BSD-3 licence) on OptiX: the reference for the browser tracer.

    python mitsuba_render.py scene.grt out_folder --w 1500 --h 2100 --spp 16,256 [--variant cuda_ad_rgb] [--bounces 7]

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
a = ap.parse_args()

t_import = time.perf_counter()
import drjit as dr
import mitsuba as mi
import numpy as np
from PIL import Image

mi.set_variant(a.variant)
from grt import drop_backs, env_radiance, load, to_linear  # noqa: E402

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
        f = mi.BSDFFlags.FrontSide | mi.BSDFFlags.BackSide
        self.m_components = [mi.BSDFFlags.DiffuseReflection | f, mi.BSDFFlags.GlossyReflection | f, mi.BSDFFlags.DiffuseTransmission | f]
        self.m_flags = self.m_components[0] | self.m_components[1] | self.m_components[2]

    def rt(self, si, active):
        c = dr.minimum(self.col.eval(si, active), 0.97)
        t = self.tr * dr.sqrt(c)
        k = 1 + 0.8 * c
        r = (k - dr.sqrt(dr.maximum(0, k * k - 3.2 * (c - 0.8 * t * t)))) / 1.6
        return dr.maximum(c * 0.02, r), t

    def probs(self, r, t, cwi):
        lr, lt = dr.max(r), dr.max(t)
        f = self.f0 + (1 - self.f0) * (1 - cwi) ** 5
        return dr.clip(f / (f + lr), 0.05, 0.9), lt / (lt + lr + f)

    def both(self, si, wo, active):
        flip = dr.select(si.wi.z < 0, -1.0, 1.0)
        wi = mi.Vector3f(si.wi.x, si.wi.y, si.wi.z * flip)
        o = mi.Vector3f(wo.x, wo.y, wo.z * flip)
        r, t = self.rt(si, active)
        cv = dr.maximum(1e-3, wi.z)
        ps, pt = self.probs(r, t, cv)
        h = dr.normalize(wi + o)
        nh, vh = dr.maximum(0, h.z), dr.maximum(1e-4, dr.dot(wi, h))
        F = self.f0 + (1 - self.f0) * (1 - vh) ** 5
        a2 = self.a * self.a
        k = nh * nh * (a2 - 1) + 1
        D = a2 / (dr.pi * k * k)
        c = dr.maximum(0, o.z)
        V = 0.5 / dr.maximum(1e-6, c * dr.sqrt(cv * cv * (1 - a2) + a2) + cv * dr.sqrt(c * c * (1 - a2) + a2))
        up = o.z > 0
        val = dr.select(up, (r * ((1 - F) / dr.pi) + mi.Color3f(F * D * V)) * c, t * (-o.z / dr.pi))
        pdf = dr.select(up, (1 - pt) * (ps * D * nh / (4 * vh) + (1 - ps) * c / dr.pi), pt * -o.z / dr.pi)
        return val & active, dr.select(active, pdf, 0)

    def sample(self, ctx, si, s1, s2, active=True):
        flip = dr.select(si.wi.z < 0, -1.0, 1.0)
        wi = mi.Vector3f(si.wi.x, si.wi.y, si.wi.z * flip)
        r, t = self.rt(si, active)
        ps, pt = self.probs(r, t, dr.maximum(1e-3, wi.z))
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

t0 = time.perf_counter()
sc = load(a.scene)
d = {'type': 'scene', 'integrator': {'type': 'aov', 'aovs': 'alb:albedo,nn:sh_normal', 'img': {'type': 'path', 'max_depth': a.bounces + 1, 'rr_depth': 4}}}
for k, m in enumerate(sc['materials']):
    if m.get('texture') is None:
        col = {'type': 'bitmap', 'bitmap': mi.Bitmap(np.full((1, 1, 3), m['color'], np.float32)), 'raw': True}
    else:
        t = to_linear(sc['textures'][m['texture']]['data'][..., :3]) * np.array(m['color'], np.float32)
        col = {'type': 'bitmap', 'bitmap': mi.Bitmap(t.astype(np.float32)), 'raw': True, 'wrap_mode': 'clamp'}
    d[f'm{k}'] = {'type': 'paper', 'col': col, 'transmit': m['transmit'], 'alpha': max(0.02, m['roughness']), 'f0': m['f0'], 'id': f'm{k}'}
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
eh, ew = 128, 256
th = (np.arange(eh) + 0.5) / eh * np.pi
ph = (np.arange(ew) + 0.5) / ew * 2 * np.pi
if not sc['env'].get('side'):  # the room only depends on the height, so any turn about z is right
    y = np.cos(th)[:, None].repeat(ew, 1)
    env = env_radiance(sc['env'], np.stack([np.zeros_like(y), np.zeros_like(y), y], -1))
else:  # Mitsuba's envmap: up = +y, direction (sin phi sin theta, cos theta, -cos phi sin theta); turned so that y becomes z
    s = np.sin(th)[:, None]
    env = env_radiance(sc['env'], np.stack([np.sin(ph)[None] * s, np.cos(ph)[None] * s, np.cos(th)[:, None].repeat(ew, 1)], -1))
d['env'] = {'type': 'envmap', 'bitmap': mi.Bitmap(env), 'to_world': T().rotate([1, 0, 0], 90)}
for k, m in enumerate(drop_backs(sc)):
    p = mi.Properties()
    p['mesh_bsdf'] = mi.load_dict(d[f"m{m['material']}"])
    me = mi.Mesh(f'mesh{k}', len(m['positions']), len(m['indices']), has_vertex_normals=True, has_vertex_texcoords=m['uvs'] is not None, props=p)
    q = mi.traverse(me)
    q['vertex_positions'] = m['positions'].ravel()
    q['vertex_normals'] = m['normals'].ravel()
    q['faces'] = m['indices'].ravel()
    if m['uvs'] is not None:
        q['vertex_texcoords'] = (m['uvs'] * [1, -1] + [0, 1]).astype(np.float32).ravel()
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


ref = None
rows = []
den = None
for spp in map(int, a.spp.split(',')):
    t0 = time.perf_counter()
    parts, left = [], spp
    acc = None
    while left:  # in passes of 64: one huge wavefront would not fit the card's memory
        n = min(64, left)
        im = mi.render(scene, spp=n, seed=sc['seed'] * 1000 + left)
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
