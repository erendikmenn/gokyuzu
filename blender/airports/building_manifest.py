"""Link available airport building models after a single-field or complete bake."""
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


def register_buildings(folder, current=None):
    folder = Path(folder)
    path = folder/'manifest.json'
    manifest = json.loads(path.read_text()) if path.is_file() else {}
    buildings = manifest.setdefault('buildings', {})
    if current:
        buildings[current] = current + '_buildings.glb'
    # Keep inherited files (e.g. İstanbul in Türkiye) and custom names. The
    # fallback extrusion is still valid for an airport with no authored model.
    for code in manifest.get('airports', []):
        name = code + '_buildings.glb'
        if code not in buildings and (folder/name).is_file():
            buildings[code] = name
    with NamedTemporaryFile(mode='w', encoding='utf-8', dir=folder, delete=False) as f:
        json.dump(manifest, f, indent=1)
    temp = Path(f.name)
    temp.chmod(0o644)
    temp.replace(path)


if __name__ == '__main__':
    import sys
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python blender/airports/building_manifest.py assets/ist/airports')
    folder = Path(sys.argv[1])
    if not (folder/'manifest.json').is_file():
        raise SystemExit('Build the airport layouts first')
    register_buildings(folder)
