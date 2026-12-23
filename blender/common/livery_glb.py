"""Livery package: a tiny GLB that carries only the base-colour maps of a livery, one material per atlas.

  .venv/bin/python blender/common/livery_glb.py <out.glb> <material>=<image.jpg> [<material>=<image.jpg> ...] [--colour etc1s]

Each material gets one degenerate triangle (glTF needs a mesh to reference it), the image embedded as JPEG. The asset
pipeline then treats it like every other exported GLB: tools/assets/textures.mjs converts the images to KTX2 and writes
<name>.phone.glb (1024² levels) for phones, and the publish build versions it. The game loads it with the asset loader
and swaps material.map on the aircraft's materials of the same name (src/aircraft/livery.js). No bpy needed.

--colour etc1s: keep the small codec even where the quality gate would choose UASTC. Saturated reds and small coloured
pictures miss its PSNR by a little without a visible difference, and a 4096² package grows from 2 to 11 MB.
"""
import json
import os
import struct
import sys


def pad4(b, fill=b'\x00'):
    return b + fill * ((4 - len(b) % 4) % 4)


def build(out, pairs, colour=None):
    bin_ = b''
    views, accessors, images, textures, materials, meshes, nodes = [], [], [], [], [], [], []
    # one shared triangle (positions + uv): three points at the origin
    pos = struct.pack('<9f', 0, 0, 0, 0, 0, 0, 0, 0, 0)
    uv = struct.pack('<6f', 0, 0, 1, 0, 0, 1)
    views.append({'buffer': 0, 'byteOffset': 0, 'byteLength': len(pos)})
    bin_ += pad4(pos)
    views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(uv)})
    bin_ += pad4(uv)
    accessors.append({'bufferView': 0, 'componentType': 5126, 'count': 3, 'type': 'VEC3', 'min': [0, 0, 0], 'max': [0, 0, 0]})
    accessors.append({'bufferView': 1, 'componentType': 5126, 'count': 3, 'type': 'VEC2'})
    for i, (mat, img) in enumerate(pairs):
        data = open(img, 'rb').read()
        views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(data)})
        bin_ += pad4(data)
        images.append({'name': os.path.splitext(os.path.basename(img))[0], 'mimeType': 'image/jpeg', 'bufferView': len(views) - 1, **({'extras': {'colour': colour}} if colour else {})})
        textures.append({'source': i, 'sampler': 0})
        materials.append({'name': mat, 'pbrMetallicRoughness': {'baseColorTexture': {'index': i}, 'metallicFactor': 0, 'roughnessFactor': 1}})
        meshes.append({'name': mat, 'primitives': [{'attributes': {'POSITION': 0, 'TEXCOORD_0': 1}, 'material': i}]})
        nodes.append({'name': mat, 'mesh': i})
    gltf = {
        'asset': {'version': '2.0', 'generator': 'gokyuzu livery_glb.py'},
        'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
        'materials': materials, 'textures': textures, 'images': images,
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}],
    }
    js = pad4(json.dumps(gltf, separators=(',', ':')).encode(), b' ')
    total = 12 + 8 + len(js) + 8 + len(bin_)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)
    print(f'[livery] {out} {total // 1024} KB, materials: {", ".join(m for m, _ in pairs)}')


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    a = sys.argv[2:]
    c = a.pop(a.index('--colour') + 1) if '--colour' in a else None
    build(sys.argv[1], [x.split('=', 1) for x in a if x != '--colour'], c)
