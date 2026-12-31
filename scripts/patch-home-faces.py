"""Home, find and instant demo screens: swap the navy initials circles for AI-generated portraits (CEO: show a face, not initials).

Reads store-screenshots/demo/<name>-1320x2868.png, writes <name>-faces-1320x2868.png (originals kept).
"""
import os
from PIL import Image, ImageDraw

D = os.path.join(os.path.dirname(__file__), "..", "store-screenshots", "demo")
S = 4
# screen -> (x, y, size, face) of each initials circle, measured on the screen
JOBS = {
    "01-home": [(58, 378, 280, "f4"), (94, 1196, 110, "f1"), (370, 1198, 110, "f6"), (646, 1196, 110, "f2"),
                (922, 1196, 110, "f5"), (1192, 1196, 110, "f3")],
    "find": [(57, 352, 276, "f1")],
    "instant": [(99, 2244, 168, "f5")],
}
for name, circles in JOBS.items():
    src = Image.open(os.path.join(D, f"{name}-1320x2868.png")).convert("RGB")
    for x, y, size, face in circles:
        f = Image.open(os.path.join(D, "parts", face + ".jpg")).convert("RGB").crop((40, 8, 272, 240))
        f = f.resize((size, size), Image.LANCZOS)
        m = Image.new("L", (size * S, size * S), 0)
        ImageDraw.Draw(m).ellipse([0, 0, size * S - 1, size * S - 1], fill=255)
        m = m.resize((size, size), Image.LANCZOS)
        src.paste(f, (x, y), m)
    src.save(os.path.join(D, f"{name}-faces-1320x2868.png"))
    print("ok", name)
