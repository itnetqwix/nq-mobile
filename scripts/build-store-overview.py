"""Contact sheet + PDFs for the store image set. Run after build-real-slides.py (venv python with Pillow)."""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "store-screenshots")
POP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "node_modules", "@expo-google-fonts", "poppins")
try:
    import importlib.util, sys
    spec = importlib.util.spec_from_file_location("bss", os.path.join(os.path.dirname(os.path.abspath(__file__)), "build-store-slides.py"))
    bss = importlib.util.module_from_spec(spec); sys.modules["bss"] = bss; spec.loader.exec_module(bss)
    f_big, f_small, f_lab = bss.pop(700, 64), bss.pop(400, 30), bss.pop(700, 30)
except Exception:
    f_big = f_small = f_lab = ImageFont.load_default()

names = {"usage-yoga": "At home", "live": "Live lesson", "locked": "Locked together", "game-plan": "Game plan", "draw": "Coach draws",
         "usage-tennis": "On the court", "locker": "Locker", "profile": "Coach profile", "home": "Home", "find": "Find a coach",
         "instant": "Instant booking", "book": "Book a time", "chat": "Chat"}

def files(folder):
    d = os.path.join(ROOT, folder)
    return sorted(f for f in os.listdir(d) if f[:2].isdigit() and f.endswith(".png") and not f.startswith("00"))

src = files("ceo-15-final")
n = len(src)
cols, tw = 5, 330
th = int(tw * 1920 / 1080)
rows = (n + cols - 1) // cols
pad = 28
sheet = Image.new("RGB", (cols * (tw + pad) + pad, 190 + rows * (th + 70 + pad)), (246, 247, 252))
d = ImageDraw.Draw(sheet)
d.text((pad, 30), f"NetQwix store images: {n} options", font=f_big, fill=(25, 40, 120))
d.text((pad, 112), "Pick by number. Round 2, after CEO feedback of 30 Dec.", font=f_small, fill=(90, 96, 120))
for i, f in enumerate(src):
    im = Image.open(os.path.join(ROOT, "ceo-15-final", f)).convert("RGB").resize((tw, th), Image.LANCZOS)
    x, y = pad + (i % cols) * (tw + pad), 190 + (i // cols) * (th + 70 + pad)
    sheet.paste(im, (x, y))
    key = f.split("-", 1)[1].rsplit("-", 1)[0]
    d.text((x, y + th + 12), f"{i+1:02d}  {names.get(key, key)}", font=f_lab, fill=(25, 40, 120))
sheet.save(os.path.join(ROOT, "ceo-15-final", "00-overview.png"), optimize=True)
sheet.save(os.path.join(ROOT, "ceo-15-final", f"NetQwix-store-images-{n}-overview-v2.pdf"), resolution=100)
pages = [Image.open(os.path.join(ROOT, "ceo-15-final-apple", f)).convert("RGB") for f in files("ceo-15-final-apple")]
pages[0].save(os.path.join(ROOT, "ceo-15-final-apple", f"NetQwix-store-images-apple-{n}-full-v2.pdf"), save_all=True, append_images=pages[1:], resolution=150)
print("ok", n)
