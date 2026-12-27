"""A350 centre stack and side-by-side EFIS and OIS units."""
from mesh import SIDES, BLACK, GREY, STEEL
from deck_kit import Panel, PANEL, BEZEL, KEY, PAD, RUBBER


def instruments(m, dash):
    panel = Panel(dash, (0, 6.431, 3.934), .31)
    panel.plate(0, 0, -.005, 1.41, .35, .294, PAD, .039, .006)
    panel.plate(0, 0, 0, 1.35, .28, .012, PANEL, .013)
    panel.bezel(m, 'ecam')
    lower = Panel(dash, (0, 6.199, 4.067), .89)
    lower.plate(0, -.013, -.004, .631, .317, .19, KEY, .027, .008)
    lower.plate(0, 0, 0, .599, .279, .011, PANEL, .015)
    lower.bezel(m, 'mfd')
    lower.bezel(m, 'isis', -.247, .048, .073, .073, False)
    for d, tag in SIDES:
        role = 'capt' if d < 0 else 'fo'
        panel.bezel(m, 'efis_'+role, d*.48)
        side = Panel(dash, (d*.866, 6.431, 3.977), .31, -d*.22)
        side.plate(d*.045, 0, 0, .476, .322, .327, PANEL, .027, .006)
        side.bezel(m, 'ois_'+role)
        # Sliding table below each main display and its release catch.
        panel.plate(d*.48, -.165, .005, .361, .056, .043, RUBBER)
        panel.plate(d*.48, -.164, .018, .322, .033, .033, KEY)
        panel.plate(d*.48, -.18, .049, .14, .026, .034, PANEL)
        panel.plate(d*.239, 0, .003, .086, .252, .008, PANEL)
        for y in (-.117, .117):
            for i in (-1, 1):
                panel.screw(d*.239+i*.034, y, .003)
        lower.plate(d*.246, -.06, .003, .094, .115, .008, PANEL)
        for i in (-1, 1):
            lower.plate(d*.246+i*.018, -.032, .009, .024, .023, .009, BEZEL)
            lower.screw(d*.246+i*.036, -.108, .004)
    panel.plate(.239, -.05, .009, .024, .121, .009, BLACK)
    pivot = panel.pt(.239, -.05, .01)
    gear = m.part('gear_handle', pivot, m.skin, 'satin')
    gear.tube(pivot, pivot+(panel.n*.072), .009, STEEL)
    tip = pivot+panel.n*.072
    for r, span, c in [(.023, .018, BEZEL), (.018, .019, GREY), (.008, .02, KEY)]:
        gear.tube(tip-panel.u*span, tip+panel.u*span, r, c, 20)
