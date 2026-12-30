"""地図の文字（SDF グリフの PBF）を BIZ UDPGothic から作る。MapLibre が Web・Android・iOS で同じように読める形。
使い方: python3 tools/build-glyphs.py  → assets/fonts/<書体>/<範囲>.pbf"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt as edt
from fontTools.ttLib import TTFont
SIZE, S, B, R, CUT, ASC = 24, 8, 3, 8, 0.25, 26.5
FONTS = {'BIZ UDPGothic Regular': 'src/BIZUDPGothic_400Regular.ttf', 'BIZ UDPGothic Bold': 'src/BIZUDPGothic_700Bold.ttf'}

def varint(n):
    o = bytearray()
    while True:
        b = n & 127; n >>= 7
        o.append(b | (128 if n else 0))
        if not n: return bytes(o)
def field(no, v):
    return varint(no << 3 | 2) + varint(len(v)) + v if isinstance(v, bytes) else varint(no << 3) + varint(v)
zz = lambda n: (n << 1) ^ (n >> 31)

def glyph(font, cp):
    ch = chr(cp); adv = font.getlength(ch) / S
    x0, y0, x1, y1 = font.getbbox(ch, anchor='ls')
    head = field(1, cp)
    if x1 <= x0 or y1 <= y0: return head + field(3, 0) + field(4, 0) + field(5, 0) + field(6, 0) + field(7, round(adv))
    l, t = int(np.floor(x0 / S)), int(np.floor(y0 / S)); w, h = int(np.ceil(x1 / S)) - l, int(np.ceil(y1 / S)) - t
    im = Image.new('L', ((w + 2 * B) * S, (h + 2 * B) * S), 0)
    ImageDraw.Draw(im).text(((B - l) * S, (B - t) * S), ch, font=font, fill=255, anchor='ls')
    a = np.asarray(im) > 127
    d = (edt(~a) - edt(a)) / S
    d = d.reshape(h + 2 * B, S, w + 2 * B, S)[:, S // 2 - 1:S // 2 + 1, :, S // 2 - 1:S // 2 + 1].mean(axis=(1, 3))
    v = np.clip(np.round(255 - 255 * (d / R + CUT)), 0, 255).astype(np.uint8)
    return head + field(2, v.tobytes()) + field(3, w) + field(4, h) + field(5, zz(l)) + field(6, zz(round(-t - ASC))) + field(7, round(adv))

def block(a):
    name, path, start, cps = a
    f = ImageFont.truetype(path, SIZE * S)
    body = field(1, name.encode()) + field(2, f'{start}-{start + 255}'.encode()) + b''.join(field(3, glyph(f, c)) for c in cps)
    os.makedirs(f'assets/fonts/{name}', exist_ok=True)
    open(f'assets/fonts/{name}/{start}-{start + 255}.pbf', 'wb').write(field(1, body))
    return len(cps)

if __name__ == '__main__':
    jobs = []
    for name, path in FONTS.items():
        have = set(TTFont(path).getBestCmap())
        want = set(range(32, 0x250)) | set(range(0x2000, 0x2700)) | set(range(0x3000, 0x3400)) | set(range(0x4e00, 0xa000)) | set(range(0xf900, 0xfb00)) | set(range(0xff00, 0xfff0))
        for s in range(0, 65536, 256):
            c = sorted(x for x in have & want if s <= x < s + 256)
            jobs.append((name, path, s, c))
    with ProcessPoolExecutor() as ex: n = sum(ex.map(block, jobs, chunksize=4))
    print(n, '字')
