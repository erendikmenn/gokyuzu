"""Order of the F-16's paints in the menu (it shows them as assets/aircraft/f16/liveries.json lists them): the default first, so
that the chosen paint is in sight when the row is longer than the screen, then the owner's order. `python3 livery_order.py <index>`."""
import json
import os
import sys

ORDER = ['soloturk', 'kaplan2016', 'ayyildiz', 'soloturkgri', 'gri', 'kaplan2014', 'kaplan2014mavi', 'atmaca']

if __name__ == '__main__':
    path = sys.argv[1]
    with open(path, encoding='utf-8') as f:
        index = json.load(f)
    rank = {name: i for i, name in enumerate(ORDER)}
    with open(path + '.new', 'w', encoding='utf-8') as f:      # (beside it: the file may be a hard link shared with other checkouts)
        json.dump(dict(sorted(index.items(), key=lambda e: (rank.get(e[0], len(rank)), e[0]))), f, ensure_ascii=False, indent=1)
        f.write('\n')
    os.replace(path + '.new', path)
