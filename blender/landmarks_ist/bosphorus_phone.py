"""Build the three lower-detail phone meshes after the desktop KTX2 pass.

blender -b -P blender/landmarks_ist/bosphorus_phone.py
The usual converter supplies the same mip chain, material policy and variant filenames.
"""

from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from bridges import SPEC_BOGAZICI, SPEC_FSM, Suspension, YSS
import lmkit


def main():
    root = HERE.parents[1]
    output = root / 'assets/ist/landmarks'
    with tempfile.TemporaryDirectory(prefix='_phone_', dir=output) as stage:
        folder = Path(stage) / 'assets/ist/landmarks'
        lmkit.TEX = str(folder / '_tex')
        lmkit.reset_scene()
        for model in (Suspension('bogazici', SPEC_BOGAZICI, 0, phone=True),
                      Suspension('fsm', SPEC_FSM, 0, phone=True), YSS(0, phone=True)):
            model.build()
            key = model.b.lid
            lmkit.export(str(folder / f'{key}.glb'), model.b.objects(key), draco_bits=19)
        subprocess.run(['node', str(root / 'tools/assets/textures.mjs'), '--root', stage,
                        '--only', 'ist/landmarks'], check=True)
        variants = [folder / (key + '.phone.glb') for key in ('bogazici', 'fsm', 'yss')]
        if not all(p.is_file() for p in variants):
            raise RuntimeError('KTX2 conversion did not produce all three phone variants')
        for path in variants:
            path.replace(output / path.name)


if __name__ == '__main__':
    main()
