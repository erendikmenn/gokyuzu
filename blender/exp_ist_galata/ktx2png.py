"""Copy of a GLB with its KTX2 (KHR_texture_basisu) textures transcoded to PNG, so Blender can import it for renders.

usage: python3 blender/exp_ist_galata/ktx2png.py <in.glb> <out.glb> <path to KTX-Software `ktx`>
(stdlib only; geometry buffers are copied as they are)
"""
import json
import os
import struct
import subprocess
import sys
import tempfile


def read_glb(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    off, js, binc = 12, None, b''
    while off < len(b):
        ln, typ = struct.unpack('<II', b[off:off + 8])
        chunk = b[off + 8:off + 8 + ln]
        if typ == 0x4E4F534A:
            js = json.loads(chunk)
        elif typ == 0x004E4942:
            binc = chunk
        off += 8 + ln
    return js, binc


def write_glb(path, js, binc):
    jb = json.dumps(js, separators=(',', ':')).encode()
    jb += b' ' * ((4 - len(jb) % 4) % 4)
    binc += b'\0' * ((4 - len(binc) % 4) % 4)
    total = 12 + 8 + len(jb) + 8 + len(binc)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A) + jb)
        f.write(struct.pack('<II', len(binc), 0x004E4942) + binc)


def main(src, dst, ktx):
    js, binc = read_glb(src)
    views = js['bufferViews']
    # rebuild the binary chunk: every buffer view copied, KTX2 images replaced by PNG
    new, nb = [], bytearray()
    png_of = {}
    with tempfile.TemporaryDirectory() as td:
        for i, im in enumerate(js.get('images', [])):
            if im.get('mimeType') == 'image/ktx2':
                v = views[im['bufferView']]
                data = binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
                kp, pp = os.path.join(td, f'{i}.ktx2'), os.path.join(td, f'{i}.png')
                open(kp, 'wb').write(data)
                subprocess.run([ktx, 'extract', '--transcode', 'rgba8', kp, pp], check=True, capture_output=True)
                png_of[im['bufferView']] = open(pp, 'rb').read()
                im['mimeType'] = 'image/png'
        for k, v in enumerate(views):
            data = png_of.get(k)
            if data is None:
                data = binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
            while len(nb) % 4:
                nb.append(0)
            v2 = dict(v)
            v2['byteOffset'] = len(nb)
            v2['byteLength'] = len(data)
            nb += data
            new.append(v2)
    js['bufferViews'] = new
    js['buffers'] = [{'byteLength': len(nb)}]
    for t in js.get('textures', []):
        ext = t.get('extensions', {})
        for e in ('KHR_texture_basisu', 'EXT_texture_webp'):
            if e in ext and 'source' not in t:
                t['source'] = ext[e]['source']
        if 'KHR_texture_basisu' in ext:
            t['source'] = ext.pop('KHR_texture_basisu')['source']
        if not ext:
            t.pop('extensions', None)
    for key in ('extensionsUsed', 'extensionsRequired'):
        if key in js:
            js[key] = [e for e in js[key] if e != 'KHR_texture_basisu']
            if not js[key]:
                del js[key]
    write_glb(dst, js, bytes(nb))


if __name__ == '__main__':
    main(*sys.argv[1:4])
