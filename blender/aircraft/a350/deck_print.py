"""Single-stroke panel legends on a 4 × 6 grid. Each stroke is a painted quad."""
from math import hypot
from functools import lru_cache

# Alternating x/y digits, space lifts the pen.
GLYPHS = {
    'A': '002640 1232', 'B': '00063645443303 3342413000', 'C': '4536160501103041',
    'D': '00062645413000', 'E': '46060040 0333', 'F': '000646 0333',
    'G': '45361605011030414323', 'H': '0006 0343 4046', 'I': '0646 2620 0040',
    'J': '0110304146', 'K': '0006 0246 1340', 'L': '060040',
    'M': '0006234640', 'N': '00064046', 'O': '103041453616050110',
    'P': '00063645443303', 'Q': '103041453616050110 2240', 'R': '00063645443303 2340',
    'S': '453616050413334241301001', 'T': '0646 2620', 'U': '060110304146',
    'V': '062046', 'W': '0610233046', 'X': '0640 0046', 'Y': '062346 2320',
    'Z': '06460040', '0': '103041453616050110 0145', '1': '042620 1040',
    '2': '05163645440040', '3': '06163645443313 3342413000', '4': '360242 3630',
    '5': '460603334241301001', '6': '4536160501103041423303', '7': '064610',
    '8': '133344453616050413 3342413010010213', '9': '43130516364541301001',
    '/': '0046', '-': '0343', '+': '0343 2521', '.': '2021', '>': '064300', '<': '460340',
}


@lru_cache(None)
def strokes(letter):
    result = []
    for path in GLYPHS[letter].split():
        points = list(zip(map(int, path[::2]), map(int, path[1::2])))
        for (x, y), (u, v) in zip(points, points[1:]):
            k = .48/hypot(u-x, v-y)
            a, b = (u-x)*k, (v-y)*k
            result.append([(x-a*.37, y-b*.37, b, -a), (u+a*.37, v+b*.37, b, -a)])
    return result


def legend(panel, x, y, z, string, h, color):
    unit = h/6
    x -= (len(string)*6-2)*unit/2
    for ch in string:
        if ch != ' ':
            for stroke in strokes(ch):
                panel.part.patch([[panel.pt(x+(u+d*a)*unit, y+(v-3+d*b)*unit, z)
                                   for d in (1, -1)] for u, v, a, b in stroke], color)
        x += 6*unit
