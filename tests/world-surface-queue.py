"""A delayed future must release capacity after the original HTTP client leaves."""
import runpy
from pathlib import Path
from concurrent.futures import Future
from tempfile import TemporaryDirectory

source = runpy.run_path(str(Path(__file__).resolve().parents[1]/'tools/geo/world/surface.py'))
fetch = source['fetch']
class Slow(Future):
    def result(self, timeout=None):
        if not self.done():
            raise TimeoutError
        return super().result()
class Pool:
    def submit(self, *args):
        return Slow()
with TemporaryDirectory() as folder:
    fetch.__globals__.update(CACHE=Path(folder),pool=Pool())
    for i in range(12):
        try:
            fetch(1, i, 2)
        except TimeoutError:
            pass
    pending = source['requests']
    assert len(pending)==12
    for job in list(pending.values()):
        job.set_result(None)
    assert not pending
    print('PASS delayed tile futures release all 12 slots')
