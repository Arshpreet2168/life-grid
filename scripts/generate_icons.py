"""Generate the Life Grid PWA icons with the Python standard library."""
import pathlib
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[1] / 'public'
ROOT.mkdir(exist_ok=True)

def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)

def tile_distance(x, y, cx, cy):
    qx, qy = abs(x-cx)-.092, abs(y-cy)-.092
    return (max(qx,0)**2 + max(qy,0)**2)**.5 + min(max(qx,qy),0) - .035

def generate(size):
    pixels = bytearray()
    for y in range(size):
        pixels.append(0)
        for x in range(size):
            u, v = (x+.5)/size, (y+.5)/size
            distances = [tile_distance(u,v,cx,cy) for cx in (.35,.65) for cy in (.35,.65)]
            nearest = min(range(4), key=distances.__getitem__)
            alpha = max(0,min(1,.5-distances[nearest]*size))
            bg = (int(8+8*(1-v)),int(18+19*(1-v)),int(30+15*(1-v)))
            fg = (75,216,194) if nearest != 3 else (104,166,245)
            pixels.extend(int(bg[i]*(1-alpha)+fg[i]*alpha) for i in range(3))
    header = struct.pack('>IIBBBBB',size,size,8,2,0,0,0)
    (ROOT / f'icon-{size}.png').write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',header) + chunk(b'IDAT',zlib.compress(pixels,9)) + chunk(b'IEND',b''))

for dimension in (192,512):
    generate(dimension)
