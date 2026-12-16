"""A fictional flight-club scene for the Çiğli start in the regional game.

Deliberately authored on an open patch in the game grid. The strip, labels,
elevation, small exhibition hall, observation deck and sheds are invented.
This scene uses no facility surveys, diagrams, military models or procedures.
"""
from shapely.geometry import LineString, box

ID = 'LTBL'
NAME = 'Çiğli · 2. Ana Jet Üssü'
X, Z, LEVEL = -168500, 282000, 3.0
HALF = 1600


def field():
    center = dict(x=X, z=Z)
    ends = [dict(ident=name, x=X+dx, z=Z, headingTrue=angle, headingGeo=angle, elevation=LEVEL)
            for name, dx, angle in [('09', -HALF, 90), ('27', HALF, 270)]]
    strip = dict(id='09/27', width=50, length=2*HALF, surface='asphalt',
                 elevation=LEVEL, center=center, ends=ends)
    # The apron and display hall share a single level foundation. Keep the
    # original terrain outside its short feathered shoulder.
    pads = [[-565, -470, 565, -120], [-1500, -172, 1500, -24]]
    return dict(icao=ID, name=NAME, military=True, fictional=True, center=center,
                elevation=LEVEL, runways=[strip], platforms=pads)


def layout(tools):
    cfg = dict(leading_zero=True, radius=2600, marking='P',
               ends=tools.all_ends(ID, cl=True, tdz=True))
    apt = tools.Airport(ID, cfg)
    apt.build_runways()

    def block(x, z, w, d):
        return box(X+x-w/2, Z+z-d/2, X+x+w/2, Z+z+d/2)

    def line(*points):
        return LineString([(X+x, Z+z) for x, z in points])

    apron = block(0, -266, 1050, 166)
    loop = line((-1450, 0), (-1450, -106), (-1416, -140), (1416, -140), (1450, -106), (1450, 0))
    paths = [(loop, 23, 'A'), (line((0, 0), (0, -140)), 22, 'B')]
    for i, x in enumerate([-435, -117, 117, 435]):
        paths.append((line((x, -140), (x, -222)), 20, chr(67+i)))
    apt.build_ground(paths, [apron])
    # Open sightlines across the apron. Pair rows of differently sized sheds
    # with a stepped glass exhibition hall, a terrace and a view tower.
    for sign in (-1, 1):
        for x, w, d, h in [(193, 84, 54, 17), (308, 100, 60, 19), (440, 115, 70, 23)]:
            apt.add_building(block(sign*x, -339-d/2, w, d), h, 'hangar', 'Çiğli hangarı')
            apt.add_building(block(sign*x, -353-d, w*.7, 26), 7, 'service', 'Atölye')
    apt.add_building(block(0, -363, 152, 58), 12, 'terminal', 'İzmir Havacılık Salonu')
    apt.add_building(block(0, -360, 86, 38), 18, 'pier', 'Seyir terası', minh=12)
    apt.add_building(block(-103, -366, 43, 35), 10, 'service', 'Uçuş kulübü')
    apt.add_building(block(109, -379, 49, 32), 8, 'service', 'İdare')
    apt.structures.append(dict(kind='tower_generic', x=108, z=-341, r=4.8, cab0=24,
                               top=33, collide=[108, -341, 4.8, 33], name='Çiğli seyir kulesi'))
    apt.light(X+108, Z-341, 37.5, tools.L_OBS_FL)
    for x in [-440, -308, -193, -52, 52, 193, 308, 440]:
        # Paint the club apron only. No parked traffic on the player's path.
        apt.mark(line((x, -202), (x, -296)).buffer(.23, cap_style='flat'), tools.YELLOW)
        apt.mark(line((x-3, -296), (x+3, -296)).buffer(.42, cap_style='flat'), tools.YELLOW)
    for side in [-1, 1]:
        for offset in (83, 247, 370, 507):
            x, z = side*offset, -318
            apt.props.append(dict(t='floodlight', x=x, z=z, h=0))
            apt.light(X+x, Z+z, 25, tools.L_FLOOD)
            apt.light(X+x, Z+z, 26.4, tools.L_OBS)
            apt.floods.append([x, z, 25])
    tools.add_windsocks(apt, ['09', '27'])
    apt.lines_extra.update(gridRot=0, fictional=True)
    apt.structures_zone = apt.paved.buffer(105)
    return apt
