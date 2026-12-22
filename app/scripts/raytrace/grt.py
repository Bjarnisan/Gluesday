"""Reads a .grt scene (app/src/raytrace/export.ts). numpy only.

Coordinates come out right-handed: x right, y UP, z out of the card (the card canvas has y down)."""
import json
import struct

import numpy as np


def load(path):
    raw = open(path, 'rb').read()
    if raw[:4] != b'GRT2':
        raise ValueError('not a GRT2 scene')
    n = struct.unpack_from('<I', raw, 4)[0]
    head = json.loads(raw[8:8 + n])
    base = 8 + n

    def arr(d, t):
        return None if d is None else np.frombuffer(raw, t, d['n'], base + d['at'])

    flip = np.array([1, -1, 1], np.float32)
    for m in head['meshes']:
        m['positions'] = arr(m['positions'], np.float32).reshape(-1, 3) * flip
        m['normals'] = arr(m['normals'], np.float32).reshape(-1, 3) * flip
        m['uvs'] = None if m['uvs'] is None else arr(m['uvs'], np.float32).reshape(-1, 2)
        i = arr(m['indices'], np.uint32).reshape(-1, 3).copy()
        p = m['positions']
        g = np.cross(p[i[:, 1]] - p[i[:, 0]], p[i[:, 2]] - p[i[:, 0]])
        turn = (g * m['normals'][i].sum(1)).sum(1) < 0  # make the winding agree with the outward normals
        i[turn] = i[turn][:, ::-1]
        m['indices'] = i
    for t in head['textures']:
        t['data'] = arr(t['data'], np.uint8).reshape(t['height'], t['width'], 4)
    for l in head['lights']:
        for k in ('center', 'u', 'v', 'dir'):
            l[k] = np.array(l[k], float) * flip
    for l in head['rigLights']:
        l['position'] = None if l['position'] is None else np.array(l['position'], float) * flip
        l['direction'] = np.array(l['direction'], float) * flip
    e = head['env']
    if e.get('side'):
        e['side']['dir'] = np.array(e['side']['dir'], float) * flip
    return head


def to_linear(srgb8):
    v = srgb8.astype(np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def env_radiance(env, d):
    """d: (..., 3) unit vectors, y up."""
    if env.get('sh'):  # nine terms per colour, in the card canvas's axes (y down): three/scene3d ambientAt
        x, y, z = d[..., 0], -d[..., 1], d[..., 2]
        b = np.stack([np.ones_like(x), y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y], -1)
        return np.maximum(0, b @ np.array(env['sh'], np.float64).reshape(9, 3)).astype(np.float32)
    t = np.clip(d[..., 2:3], 0, None)
    h, z = np.array(env['horizon'], np.float32), np.array(env['zenith'], np.float32)
    out = h + (z - h) * t
    if env.get('side'):
        out = out + np.clip((d * env['side']['dir']).sum(-1, keepdims=True), 0, None) * np.array(env['side']['radiance'], np.float32)
    return out.astype(np.float32)


def faces_down(m):
    """Is this the back face of a sheet? (The three parts of a sheet share their vertices: only the used ones count.)"""
    return m['normals'][np.unique(m['indices']), 2].mean() < -0.3


def drop_backs(head):
    """The meshes to trace when a sheet is ONE surface that scatters to both sides: backs of see-through sheets go."""
    return [m for m in head['meshes'] if not (head['materials'][m['material']]['transmit'] > 0 and faces_down(m))]


def split_rt(col, transmit):
    """Reflectance and transmittance of one sheet whose pile shows `col` (same formula as shaders.ts)."""
    t = transmit * np.sqrt(col)
    k = 1 + 0.8 * col
    r = (k - np.sqrt(np.maximum(0, k * k - 3.2 * (col - 0.8 * t * t)))) / 1.6
    return np.maximum(col * 0.02, r), t
