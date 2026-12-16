"""Shared coordinates and isolated working directories for the Menderes survey."""
from contextlib import contextmanager
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from common import CACHE, X0, Z0  # noqa: E402

WORK = CACHE / 'menderes'
DELTA = WORK / 'delta'
TERRAIN = DELTA / 'terrain'
META = WORK / 'relief.json'
# A buffer around a 10 x 10 block of L8 squares, including the airport approach.
SURVEY = (37.914, 26.833, 38.334, 27.352)
X, Z, SIZE = X0 + 36*4096, Z0 + 156*4096, 40960
BUILDINGS = (26.936, 37.954, 27.237, 38.274)  # GeoParquet order W, S, E, N
RELEASE = '2026-11-18.0'
FOOTPRINTS = WORK / RELEASE / 'overture'


@contextmanager
def settings(module, **overrides):
    """Scope the original builders' process-global paths to this offline job."""
    previous = {k: getattr(module, k) for k in overrides}
    try:
        vars(module).update(overrides)
        yield
    finally:
        vars(module).update(previous)
