"""Build App Store / Google Play slides for NetQwix (v2).

Layout follows the top store listings (Zomato, Swiggy, Unacademy, PW): flat brand colour, big centred
2-line headline, one COMPLETE phone with real app UI, and floating cards that break out of the phone.
The phone is never cropped or stretched. All screens are store-safe demo data (see
store_demo_screens.py and store_app_screens.py); people are AI-generated.

Usage:  python scripts/build-store-slides.py [--install]
Needs:  pillow numpy
Output: store-screenshots/slides/apple-iphone-6.9/*.png  (1320x2868)
        store-screenshots/slides/google-play-phone/*.png (1080x1920)
"""
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "store-screenshots")
DEMO = os.path.join(SHOTS, "demo")
ASSETS = os.path.join(SHOTS, "photos", "demo-assets")
CUTS = os.path.join(SHOTS, "photos", "cutouts")
OUT = os.path.join(SHOTS, "slides")
POP = os.path.join(ROOT, "node_modules/@expo-google-fonts/poppins")

BLUE_TOP, BLUE_BOT = (24, 58, 150), (13, 32, 100)  # site navy #112B78 family
CIRCLE = (22, 52, 138)
MINT = (61, 240, 176)
GOLD = (255, 200, 61)  # NetQwix gold (same as the Zizzy spark)
GOLD_SOFT = (255, 243, 176)
NAVY = (6, 10, 92)
WHITE = (255, 255, 255)
SUB = (214, 224, 255)
SIZES = {"apple-iphone-6.9": (1320, 2868), "google-play-phone": (1080, 1920)}


def pop(weight, size):
    name = {400: "400Regular", 500: "500Medium", 600: "600SemiBold", 700: "700Bold", 800: "800ExtraBold"}[weight]
    return ImageFont.truetype(os.path.join(POP, name, f"Poppins_{name}.ttf"), int(size))


# fx/fy = card centre as a fraction of the canvas
SLIDES = [
    dict(n="01-live", screen="live-lesson-1320x2868.png", head=["Live lessons", "with {real coaches}"],
         sub="Video-call a coach. They draw on your video as you move.",
         floats=[dict(k="coach", fx=0.30, fy=0.745, face=1, name="Morgan Ellis", info="Golf coach  ·  5.0"),
                 dict(k="live", fx=0.84, fy=0.33)]),
    dict(n="02-find", screen="find-faces-1320x2868.png", head=["Find the", "{right coach}"],
         sub="Browse experts by sport, rating and rate.",
         floats=[dict(k="coach", fx=0.72, fy=0.865, face=1, name="Chris Hayes", info="Tennis coach  ·  5.0"),
                 dict(k="chip", fx=0.14, fy=0.49, text="Golf, tennis, more")]),
    dict(n="03-locker", screen="locker-1320x2868.png", head=["Every clip.", "Every {game plan}."],
         sub="Recordings, clips and plans in one place.", person="locker-person-cut.png",
         floats=[dict(k="chip", fx=0.85, fy=0.52, text="Recordings"),
                 dict(k="chip", fx=0.85, fy=0.585, text="Game plans")]),
    dict(n="04-draw", screen=None, head=["Your coach marks", "up your {swing}"],
         sub="Draw, slow-mo and capture key moments, live.", person=os.path.join(CUTS, "03-live.png"), hero=True,
         floats=[]),  # Phil 2026-12-30: pop-ups not relevant to this photo, photo kept
    dict(n="05-book", screen="02-sessions-1320x2868.png", head=["Book a time,", "or go {instant}"],
         sub="Scheduled lessons, or a coach who is online now.",
         floats=[dict(k="chip", fx=0.14, fy=0.43, text="Instant lesson", dot=(34, 197, 94)),
                 dict(k="chip", fx=0.86, fy=0.70, text="Pay by card")]),
    dict(n="06-chat", screen="03-chats-1320x2868.png", head=["Stay in touch", "between {lessons}"],
         sub="Message your coach, including voice notes.",
         floats=[dict(k="voice", fx=0.70, fy=0.835, text="0:12"),
                 dict(k="bubble", fx=0.33, fy=0.90, text="Nice tempo! Go slower.")]),
    dict(n="07-gameplan", screen="game-plan-1320x2868.png", head=["Every lesson ends", "with a {game plan}"],
         sub="Marked-up frames and notes, sent as one PDF.",
         floats=[dict(k="chip", fx=0.86, fy=0.43, text="Marked-up frames"), dict(k="chip", fx=0.86, fy=0.70, text="One PDF to share")]),
    dict(n="08-safe", screen="04-account-1320x2868.png", head=["Safe and in", "your {control}"],
         sub="Secure payments. Report, block, delete anytime.",
         floats=[dict(k="chip", fx=0.14, fy=0.64, text="Report, block"), dict(k="chip", fx=0.86, fy=0.50, text="Delete anytime"),
                 dict(k="chip", fx=0.14, fy=0.80, text="Secure payments")]),
    dict(n="09-home", screen="01-home-faces-1320x2868.png", head=["Your whole game,", "on one {home}"],
         sub="Lessons, coaches and clips the moment you open the app.",
         floats=[dict(k="chip", fx=0.86, fy=0.62, text="Fresh clips")]),  # "Next lesson" chip removed (Phil: floats, wrong message)
    dict(n="10-instant", screen="instant-faces-1320x2868.png", head=["Coach online?", "Start {instantly}"],
         sub="See who is online now and book in seconds.",
         floats=[dict(k="chip", fx=0.14, fy=0.42, text="Online now", dot=(34, 197, 94)), dict(k="chip", fx=0.86, fy=0.66, text="Book now")]),
    dict(n="11-profile", screen="profile-1320x2868.png", head=["Know your coach", "before you {book}"],
         sub="Ratings, reviews, rates and open slots.",
         floats=[dict(k="chip", fx=0.14, fy=0.43, text="Verified expert"), dict(k="chip", fx=0.86, fy=0.60, text="Real reviews")]),
    dict(n="12-wallet", screen="wallet-1320x2868.png", head=["Add funds,", "pay in a {tap}"],
         sub="One wallet for every lesson you book.",
         floats=[dict(k="chip", fx=0.14, fy=0.44, text="Add funds"), dict(k="chip", fx=0.86, fy=0.335, text="Secure payments")]),
    dict(n="13-points", screen="points-1320x2868.png", head=["Earn points on", "every {lesson}"],
         sub="Collect points and redeem them for credit.",
         floats=[dict(k="chip", fx=0.86, fy=0.385, text="Redeem for credit"), dict(k="chip", fx=0.86, fy=0.74, text="Milestones")]),
    dict(n="14-zizzy", screen="zizzy-1320x2868.png", head=["Ask {Zizzy},", "your app helper"],
         sub="Quick answers and booking help, right in chat.",
         floats=[dict(k="chip", fx=0.13, fy=0.47, text="Book a session"), dict(k="chip", fx=0.86, fy=0.545, text="Quick answers")]),
    dict(n="15-packages", screen="packages-1320x2868.png", head=["Save with lesson", "{packages}"],
         sub="Bundle 3, 5 or 10 lessons and pay less per session.",
         floats=[dict(k="chip", fx=0.14, fy=0.45, text="Save up to 15%"), dict(k="chip", fx=0.86, fy=0.68, text="Schedule easily")]),
]


def background(w, h):
    top = Image.new("RGB", (w, h), BLUE_TOP)
    bot = Image.new("RGB", (w, h), BLUE_BOT)
    return Image.composite(bot, top, Image.linear_gradient("L").resize((w, h))).convert("RGBA")


def runs(line):
    out, cur, acc = [], "", False
    for ch in line:
        if ch == "{":
            if cur:
                out.append((cur, acc))
            cur, acc = "", True
        elif ch == "}":
            out.append((cur, acc))
            cur, acc = "", False
        else:
            cur += ch
    if cur:
        out.append((cur, acc))
    return out


def draw_head(img, s, w, h):
    d = ImageDraw.Draw(img)
    size = int(w * 0.098)
    plain = lambda l: l.replace("{", "").replace("}", "")
    while max(d.textlength(plain(l), font=pop(800, size)) for l in s["head"]) > w * 0.9:
        size -= 2
    y = int(h * 0.05)
    for line in s["head"]:
        total = d.textlength(plain(line), font=pop(800, size))
        x = (w - total) / 2
        for text, acc in runs(line):
            d.text((x, y), text, font=pop(800, size), fill=GOLD if acc else WHITE)
            x += d.textlength(text, font=pop(800, size))
        y += int(size * 1.22)
    sub = int(w * 0.037)
    while d.textlength(s["sub"], font=pop(500, sub)) > w * 0.88:
        sub -= 1
    d.text((w / 2, y + int(size * 0.10)), s["sub"], font=pop(500, sub), fill=SUB, anchor="mt")
    return y + int(size * 0.10) + int(sub * 2.0)


def shadow_paste(img, layer, pos, blur=28, opacity=120, offset=(0, 18)):
    a = layer.split()[-1].point(lambda v: v * opacity // 255)
    sh = Image.new("RGBA", layer.size, (0, 0, 40, 0))
    sh.putalpha(a)
    pad = blur * 3
    canvas = Image.new("RGBA", (layer.width + 2 * pad, layer.height + 2 * pad), (0, 0, 0, 0))
    canvas.paste(sh, (pad, pad))
    canvas = canvas.filter(ImageFilter.GaussianBlur(blur))
    img.alpha_composite(canvas, (max(0, pos[0] - pad + offset[0]), max(0, pos[1] - pad + offset[1])))
    img.alpha_composite(layer, (pos[0], pos[1]))


def phone(img, src, w, h, top):
    """Complete device: full bezel and bottom corners inside the canvas, screen never distorted."""
    shot = Image.open(os.path.join(DEMO, src)).convert("RGB")
    ratio = shot.height / shot.width
    bz = lambda pw: int(pw * 0.02)
    avail = h - top - int(h * 0.025)
    pw = min(int(w * 0.68), int((avail - 2 * bz(int(w * 0.68))) / ratio) + 2 * bz(int(w * 0.68)))
    b = bz(pw)
    iw = pw - 2 * b
    shot = shot.resize((iw, int(iw * ratio)), Image.LANCZOS)
    ph = shot.height + 2 * b
    body = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    rad = int(pw * 0.135)
    bd.rounded_rectangle([0, 0, pw - 1, ph - 1], radius=rad, fill=(14, 16, 34))
    bd.rounded_rectangle([2, 2, pw - 3, ph - 3], radius=rad - 2, outline=(222, 178, 70), width=4)
    m = Image.new("L", shot.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, shot.width - 1, shot.height - 1], radius=int(rad - b * 0.6), fill=255)
    body.paste(shot, (b, b), m)
    x = (w - pw) // 2
    shadow_paste(img, body, (x, top), blur=34, opacity=150, offset=(0, 26))
    d = ImageDraw.Draw(img)
    for yy, hh in ((0.17, 0.045), (0.24, 0.07), (0.33, 0.07)):  # side buttons
        d.rounded_rectangle([x - 5, top + ph * yy, x, top + ph * (yy + hh)], radius=3, fill=(40, 44, 80))
    d.rounded_rectangle([x + pw, top + ph * 0.27, x + pw + 5, top + ph * 0.35], radius=3, fill=(40, 44, 80))
    return (x, top, pw, ph)


def circle_img(im, d):
    sq = im.crop(((im.width - min(im.size)) // 2, 0, (im.width + min(im.size)) // 2, min(im.size))) if im.width != im.height else im
    sq = sq.resize((d, d), Image.LANCZOS).convert("RGBA")
    m = Image.new("L", (d, d), 0)
    ImageDraw.Draw(m).ellipse([0, 0, d - 1, d - 1], fill=255)
    sq.putalpha(m)
    return sq


def faces():
    g = Image.open(os.path.join(ASSETS, "coach-portraits-grid.png")).convert("RGB")
    boxes = [(c, r) for r in ((25, 404), (428, 807)) for c in ((25, 408), (431, 817), (840, 1223))]
    return [g.crop((c[0], r[0], c[1], r[1])) for c, r in boxes]


def card(w, kind, spec):
    """Floating UI card in the app's own look: white, navy text, Poppins."""
    u = w / 1320
    if kind == "chip":
        fs = int(36 * u)
        f = pop(700, fs)
        tw = int(ImageDraw.Draw(Image.new("RGB", (1, 1))).textlength(spec["text"], font=f))
        ph = int(fs * 2.15)
        pad = int(fs * 0.8)
        cw = tw + ph + pad
        L = Image.new("RGBA", (cw, ph), (0, 0, 0, 0))
        d = ImageDraw.Draw(L)
        d.rounded_rectangle([0, 0, cw - 1, ph - 1], radius=ph // 2, fill=WHITE)
        r = int(ph * 0.3)
        cx, cy = int(pad * 0.9) + r, ph // 2
        col = spec.get("dot")
        if col:
            d.ellipse([cx - r * 0.55, cy - r * 0.55, cx + r * 0.55, cy + r * 0.55], fill=col)
        else:
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GOLD)
            d.line([(cx - r * 0.5, cy), (cx - r * 0.1, cy + r * 0.45), (cx + r * 0.55, cy - r * 0.38)], fill=NAVY,
                   width=max(3, int(r * 0.3)), joint="curve")
        d.text((cx + r + int(fs * 0.45), cy), spec["text"], font=f, fill=NAVY, anchor="lm")
        return L
    if kind == "live":
        fs = int(38 * u)
        f = pop(800, fs)
        ph = int(fs * 2.2)
        cw = int(ph * 2.6)
        L = Image.new("RGBA", (cw, ph), (0, 0, 0, 0))
        d = ImageDraw.Draw(L)
        d.rounded_rectangle([0, 0, cw - 1, ph - 1], radius=ph // 2, fill=(239, 68, 68))
        d.ellipse([ph * 0.32, ph * 0.38, ph * 0.56, ph * 0.62], fill=WHITE)
        d.text((ph * 0.72, ph / 2), "LIVE", font=f, fill=WHITE, anchor="lm")
        return L
    if kind == "coach":
        ch = int(300 * u)
        cw = int(780 * u)
        L = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        d = ImageDraw.Draw(L)
        d.rounded_rectangle([0, 0, cw - 1, ch - 1], radius=int(ch * 0.26), fill=WHITE)
        av = int(ch * 0.66)
        L.alpha_composite(circle_img(faces()[spec["face"]], av), (int(ch * 0.17), (ch - av) // 2))
        x = int(ch * 0.17) + av + int(ch * 0.15)
        d.text((x, ch * 0.40), spec["name"], font=pop(700, 46 * u), fill=NAVY, anchor="ls")
        part, rate = spec["info"].split("  ·  ")
        d.text((x, ch * 0.70), part, font=pop(500, 33 * u), fill=(92, 99, 112), anchor="ls")
        sx = x + d.textlength(part, font=pop(500, 33 * u)) + 34 * u
        sy, sr = ch * 0.63, 15 * u
        pts = []
        for i in range(10):
            a = -math.pi / 2 + i * math.pi / 5
            rr = sr if i % 2 == 0 else sr * 0.45
            pts.append((sx + rr * math.cos(a), sy + rr * math.sin(a)))
        d.polygon(pts, fill=(245, 180, 0))
        d.text((sx + 26 * u, ch * 0.70), rate, font=pop(600, 33 * u), fill=NAVY, anchor="ls")
        return L
    if kind in ("bubble", "voice"):
        fs = int(38 * u)
        f = pop(600, fs)
        if kind == "bubble":
            tw = int(ImageDraw.Draw(Image.new("RGB", (1, 1))).textlength(spec["text"], font=f))
            cw, ch = tw + int(fs * 2.2), int(fs * 3)
        else:
            cw, ch = int(560 * u), int(fs * 3)
        L = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        d = ImageDraw.Draw(L)
        fill = WHITE if kind == "bubble" else (0, 0, 128)
        d.rounded_rectangle([0, 0, cw - 1, ch - 1], radius=int(ch * 0.4), fill=fill)
        if kind == "bubble":
            d.text((fs * 1.1, ch / 2), spec["text"], font=f, fill=NAVY, anchor="lm")
        else:
            cx, cy = int(ch * 0.5), ch // 2
            d.ellipse([cx - ch * 0.28, cy - ch * 0.28, cx + ch * 0.28, cy + ch * 0.28], fill=WHITE)
            d.polygon([(cx - ch * 0.08, cy - ch * 0.13), (cx - ch * 0.08, cy + ch * 0.13), (cx + ch * 0.14, cy)], fill=(0, 0, 128))
            bx = cx + ch * 0.5
            for i in range(26):
                hgt = (math.sin(i * 1.7) * 0.5 + 0.55) * ch * 0.42
                d.rounded_rectangle([bx + i * 11 * u, cy - hgt / 2, bx + i * 11 * u + 6 * u, cy + hgt / 2], radius=3, fill=WHITE)
            d.text((cw - fs * 0.9, cy), spec["text"], font=pop(600, fs * 0.85), fill=WHITE, anchor="rm")
        return L
    raise ValueError(kind)


def place_float(img, spec, w, h):
    c = card(w, spec["k"], spec)
    m = int(w * 0.025)
    pos = (min(max(int(spec["fx"] * w - c.width / 2), m), w - m - c.width), int(spec["fy"] * h - c.height / 2))
    shadow_paste(img, c, pos, blur=20, opacity=130, offset=(0, 14))


def place_person(img, path, w, h, top, hero):
    p = path if os.path.isabs(path) else os.path.join(ASSETS, path)
    cut = Image.open(p).convert("RGBA")
    cut = cut.crop(cut.getbbox())
    if hero:
        sc = min((h - top) * 0.98 / cut.height, w * 0.98 / cut.width)
    else:
        sc = h * 0.35 / cut.height
    cut = cut.resize((int(cut.width * sc), int(cut.height * sc)), Image.LANCZOS)
    pos = ((w - cut.width) // 2, h - cut.height) if hero else (-int(w * 0.10), h - cut.height)
    shadow_paste(img, cut, pos, blur=26, opacity=110, offset=(8, 10))


def render(s, w, h):
    """One slide as an RGBA image of size w x h."""
    img = background(w, h)
    top = draw_head(img, s, w, h)
    r = int(w * 0.64)
    cx, cy = w // 2, int(top + (h - top) * 0.50)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([cx - r, cy - r, cx + r, cy + r], fill=CIRCLE + (255,))
    img.alpha_composite(glow)
    ring = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    rr = int(r * 1.045)
    ImageDraw.Draw(ring).ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=GOLD + (170,), width=max(3, w // 300))
    img.alpha_composite(ring)
    if s["screen"]:
        phone(img, s["screen"], w, h, int(top + h * 0.012))
    if s.get("person"):
        place_person(img, s["person"], w, h, top, s.get("hero"))
    for fl in s["floats"]:
        place_float(img, fl, w, h)
    return img


def build():
    # Screens are rendered once into store-screenshots/demo (see demo/html/*.html); not regenerated here.
    for folder, (w, h) in SIZES.items():
        os.makedirs(os.path.join(OUT, folder), exist_ok=True)
        for f in os.listdir(os.path.join(OUT, folder)):
            os.remove(os.path.join(OUT, folder, f))
        for s in SLIDES:
            render(s, w, h).convert("RGB").save(os.path.join(OUT, folder, f"{s['n']}-{w}x{h}.png"), optimize=True)
            print(folder, s["n"])


def install():
    import shutil
    targets = {
        "apple-iphone-6.9": os.path.join(ROOT, "store/apple/screenshot/en-US/APP_IPHONE_67"),
        "google-play-phone": os.path.join(ROOT, "store/google-play/phone"),
    }
    for folder, dest in targets.items():
        os.makedirs(dest, exist_ok=True)
        for f in os.listdir(dest):
            if f.endswith(".png"):
                os.remove(os.path.join(dest, f))
        # Store limits: Apple 10 per device size, Google Play phone 8. NOTE: the CEO-approved 13-image set is
        # installed by `build-real-slides.py --install-only`, not from here.
        cap = 10 if folder.startswith("apple") else 8
        for f in sorted(os.listdir(os.path.join(OUT, folder)))[:cap]:
            shutil.copy2(os.path.join(OUT, folder, f), os.path.join(dest, f))
        print("installed", folder, "->", os.path.relpath(dest, ROOT))


if __name__ == "__main__":
    build()
    if "--install" in sys.argv:
        install()
