# Cuts static weights from the brand's variable font (brand/fonts/InrangeText-Variable.ttf) for React Native,
# which cannot pick weights from a variable font on Android. Run: uv run --with fonttools python tools/fonts.py
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
here = Path(__file__).resolve().parent.parent
src = here.parent / "brand/fonts/InrangeText-Variable.ttf"
for weight, style in [(400, "Regular"), (600, "SemiBold"), (700, "Bold")]:
    font = instantiateVariableFont(TTFont(src), {"wght": weight})
    names = font["name"]
    for rec in list(names.names):
        value = {1: f"Inrange Text {style}", 2: "Regular", 4: f"Inrange Text {style}", 6: f"InrangeText-{style}", 16: "Inrange Text", 17: style}.get(rec.nameID)
        if value:
            names.setName(value, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
    font.save(here / f"assets/fonts/InrangeText-{style}.ttf")
    print("wrote", f"InrangeText-{style}.ttf")
