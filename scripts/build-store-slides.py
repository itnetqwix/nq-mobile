"""Build App Store / Google Play marketing slides for NetQwix.

Style follows Zomato / Swiggy / Instamart / Zoomcar: flat vivid colour, huge headline,
real app screen in a phone cropped at the bottom edge, and a cut-out person who breaks
out of the frame in front of the phone.

Usage:  python scripts/build-store-slides.py
Needs:  pillow numpy rembg onnxruntime   (rembg only to cut out new photos)
Input:  store-screenshots/photos/<slide>.jpg|png   any background; it is removed automatically
Output: store-screenshots/slides/apple-iphone-6.9/*.png   1320x2868
        store-screenshots/slides/google-play-phone/*.png  1080x1920
"""
import math
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOTION = os.path.join(ROOT, "..", "nq-motion")
SHOTS = os.path.join(ROOT, "store-screenshots")
PHOTOS = os.path.join(SHOTS, "photos")
CUTS = os.path.join(PHOTOS, "cutouts")
OUT = os.path.join(SHOTS, "slides")

BLUE_TOP = (38, 70, 255)
BLUE_BOT = (12, 24, 175)
CIRCLE = (70, 105, 255)
MINT = (61, 240, 176)
WHITE = (255, 255, 255)
FONT = "/System/Library/Fonts/Avenir Next.ttc"
HEAVY, MEDIUM = 8, 5


def font(size, idx=HEAVY):
    return ImageFont.truetype(FONT, size, index=idx)


# screen: real app capture shown in the phone (None = no phone, the person is the hero)
# who: "left" = person bottom-left in front of the phone, "hero" = big and centred
SLIDES = [
    dict(n="01-hero", screen=None, who="hero", logo=True,
         head=["Live lessons", "with {real coaches}"], sub="Video-call a coach. Get feedback as you move."),
    dict(n="02-find", screen=os.path.join(MOTION, "capture/p04.png"), crop=0.88, who="left",
         head=["Find the {right coach}"], sub="Browse experts by sport, rating and rate."),
    dict(n="03-live", screen=None, who="hero",
         head=["Learn {live},", "one-on-one"], sub="Your coach marks up your video as you move."),
    dict(n="04-book", screen=None, who="hero",
         head=["Book a time,", "or go {instant}"], sub="Scheduled lessons, or an expert who is online now."),
    dict(n="05-clips", screen=os.path.join(SHOTS, "01-home-1320x2868.png"), who="left",
         head=["Every clip.", "Every {game plan}."], sub="Recordings, clips and plans in one place.",
         pills=["Lesson recordings", "Key-moment clips", "Game plan after every session"]),
    dict(n="06-chat", screen=os.path.join(SHOTS, "03-chats-1320x2868.png"), who="left",
         head=["Stay in touch", "between {lessons}"], sub="Message your coach, including voice notes.",
         pills=["Chat with your coach", "Send voice messages", "Groups and friends"]),
    dict(n="07-expert", screen=os.path.join(SHOTS, "02-sessions-1320x2868.png"), who="left",
         head=["For experts:", "your {hours}, your rate"], sub="Set availability, coach live, get paid out.",
         pills=["Set your own rate", "Go online for instant lessons", "Paid out to your bank"]),
    dict(n="08-safe", screen=os.path.join(SHOTS, "04-account-1320x2868.png"), who="left",
         head=["Safe and in", "your {control}"], sub="Secure payments. Report, block, and delete anytime.",
         pills=["Secure card payments", "Report or block anyone", "Delete your account anytime"]),
]

SIZES = {"apple-iphone-6.9": (1320, 2868), "google-play-phone": (1080, 1920)}


def find_photo(n):
    for ext in ("jpg", "jpeg", "png", "webp"):
        f = os.path.join(PHOTOS, f"{n}.{ext}")
        if os.path.exists(f):
            return f
    return None


def cutout(n):
    """RGBA person cut-out for slide n (cached in photos/cutouts), or None if no photo yet."""
    src = find_photo(n)
    if not src:
        return None
    cached = os.path.join(CUTS, f"{n}.png")
    if os.path.exists(cached) and os.path.getmtime(cached) >= os.path.getmtime(src):
        return Image.open(cached).convert("RGBA")
    from rembg import remove  # heavy import, only when a new photo needs cutting
    os.makedirs(CUTS, exist_ok=True)
    out = remove(Image.open(src).convert("RGB"))
    out.save(cached)
    return out


# Coach-style mint markup, in pixel coords of the ORIGINAL photo (756x1344).
# lines: straight segments, dots: joint markers, curves: quadratic beziers with arrow head
MARKUP = {
    "01-hero": dict(lines=[((262, 434), (535, 562))],
                    dots=[(250, 430), (215, 527), (405, 525), (305, 712), (372, 712), (535, 562)],
                    curves=[((545, 600), (440, 300), (185, 440))]),
    "03-live": dict(lines=[((705, 700), (345, 1012))],
                    dots=[(705, 700), (345, 1012), (310, 612), (655, 618), (590, 948)],
                    curves=[((330, 760), (180, 640), (300, 520))]),
}


def draw_markup(cut, n):
    spec = MARKUP.get(n)
    if not spec:
        return cut
    W = cut.width
    k = W / 756
    glow = Image.new("RGBA", cut.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    lay = Image.new("RGBA", cut.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)

    def pt(p):
        return (p[0] * k, p[1] * k)

    lw = max(3, int(7 * k))
    for a, b in spec.get("lines", []):
        for dd, col, wd in ((gd, MINT + (255,), lw * 3), (d, MINT + (255,), lw)):
            dd.line([pt(a), pt(b)], fill=col, width=wd)
    for p0, p1, p2 in spec.get("curves", []):
        pts = []
        for i in range(41):
            t = i / 40
            x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
            y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
            pts.append(pt((x, y)))
        for i in range(0, 40, 2):  # dashed
            for dd, wd in ((gd, lw * 3), (d, lw)):
                dd.line([pts[i], pts[i + 1]], fill=MINT + (255,), width=wd)
        (x1, y1), (x2, y2) = pts[-6], pts[-1]
        ang = math.atan2(y2 - y1, x2 - x1)
        ah = 34 * k
        tri = [(x2, y2), (x2 - ah * math.cos(ang - 0.45), y2 - ah * math.sin(ang - 0.45)),
               (x2 - ah * math.cos(ang + 0.45), y2 - ah * math.sin(ang + 0.45))]
        gd.polygon(tri, fill=MINT + (255,))
        d.polygon(tri, fill=MINT + (255,))
    for c in spec.get("dots", []):
        x, y = pt(c)
        for dd, r, col in ((gd, 20 * k, MINT + (255,)), (d, 12 * k, WHITE + (255,)), (d, 8 * k, MINT + (255,))):
            dd.ellipse([x - r, y - r, x + r, y + r], fill=col)
    glow = glow.filter(ImageFilter.GaussianBlur(10 * k))
    glow.putalpha(glow.split()[-1].point(lambda v: int(v * 0.55)))
    out = cut.copy()
    out.alpha_composite(glow)
    out.alpha_composite(lay)
    return out


def background(w, h):
    top = Image.new("RGB", (w, h), BLUE_TOP)
    bot = Image.new("RGB", (w, h), BLUE_BOT)
    return Image.composite(bot, top, Image.linear_gradient("L").resize((w, h)))


def head_runs(line):
    runs, cur, acc = [], "", False
    for ch in line:
        if ch == "{":
            if cur:
                runs.append((cur, acc))
            cur, acc = "", True
        elif ch == "}":
            runs.append((cur, acc))
            cur, acc = "", False
        else:
            cur += ch
    if cur:
        runs.append((cur, acc))
    return runs


def draw_head(img, s, w, h):
    d = ImageDraw.Draw(img)
    size = int(w * 0.105)
    measure = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    while max(measure.textlength(l.replace("{", "").replace("}", ""), font=font(size)) for l in s["head"]) > w * 0.86:
        size -= 2
    y = int(h * 0.05)
    if s.get("logo"):
        icon = Image.open(os.path.join(ROOT, "assets/app-icon.png")).convert("RGB")
        isz = int(w * 0.12)
        icon = icon.resize((isz, isz), Image.LANCZOS)
        m = Image.new("L", (isz, isz), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, isz, isz], radius=int(isz * 0.22), fill=255)
        img.paste(icon, (int(w * 0.07), y), m)
        d.text((int(w * 0.07) + isz + int(w * 0.03), y + isz // 2), "NetQwix",
               font=font(int(w * 0.07)), fill=WHITE, anchor="lm")
        y += isz + int(h * 0.025)
    for line in s["head"]:
        x = int(w * 0.07)
        for text, acc in head_runs(line):
            d.text((x, y), text, font=font(size), fill=MINT if acc else WHITE)
            x += d.textlength(text, font=font(size))
        y += int(size * 1.12)
    sub = int(w * 0.04)
    while measure.textlength(s["sub"], font=font(sub, MEDIUM)) > w * 0.86:
        sub -= 1
    d.text((int(w * 0.07), y + int(size * 0.1)), s["sub"], font=font(sub, MEDIUM), fill=(214, 224, 255))
    return y + int(size * 0.1) + int(sub * 1.7)


def shadowed_paste(img, layer, pos, blur=30, opacity=120, offset=(0, 18)):
    a = layer.split()[-1].point(lambda v: v * opacity // 255)
    sh = Image.new("RGBA", layer.size, (0, 0, 40, 0))
    sh.putalpha(a)
    pad = blur * 3
    canvas = Image.new("RGBA", (layer.width + 2 * pad, layer.height + 2 * pad), (0, 0, 0, 0))
    canvas.paste(sh, (pad, pad))
    canvas = canvas.filter(ImageFilter.GaussianBlur(blur))
    img.paste(canvas, (pos[0] - pad + offset[0], pos[1] - pad + offset[1]), canvas)
    img.paste(layer, pos, layer)


def decorations(img, w, h, hero):
    """Big soft circle + mint tracing arc, like the shapes behind subjects on competitor slides."""
    ov = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    if hero:
        r = int(w * 0.62)
        cx, cy = w // 2, int(h * 0.68)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=CIRCLE + (255,))
        pts = []
        for i in range(61):
            ang = math.radians(200 + 150 * i / 60)
            pts.append((cx + math.cos(ang) * r * 0.93, cy + math.sin(ang) * r * 0.93))
        for i, (px, py) in enumerate(pts):
            if i % 3 == 0:
                rr = int(w * 0.007)
                d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=MINT + (255,))
        ex, ey = pts[-1]
        rr = int(w * 0.022)
        d.ellipse([ex - rr, ey - rr, ex + rr, ey + rr], fill=MINT + (255,))
    else:
        r = int(w * 0.55)
        cx, cy = int(w * 0.15), int(h * 0.80)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=CIRCLE + (190,))
    img.alpha_composite(ov)


def phone(img, src, w, h, top, crop=1.0):
    bezel = int(w * 0.017)
    shot = Image.open(src).convert("RGB")
    shot = shot.crop((0, 0, shot.width, int(shot.height * crop)))
    need = (h - top + w * 0.06) * shot.width / shot.height + 2 * bezel  # width at which the phone bleeds off the bottom
    pw = int(min(max(w * 0.78, need), w * 0.88))
    iw = pw - 2 * bezel
    shot = shot.resize((iw, int(iw * shot.height / shot.width)), Image.LANCZOS)
    want = int(h - top + w * 0.06)
    if shot.height < want:  # pad with the screen's own background so the phone still bleeds off
        pad = Image.new("RGB", (iw, want), shot.getpixel((6, shot.height - 1)))
        pad.paste(shot, (0, 0))
        shot = pad
    body = Image.new("RGBA", (pw, shot.height + 2 * bezel), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    rad = int(pw * 0.13)
    bd.rounded_rectangle([0, 0, pw, body.height], radius=rad, fill=(14, 16, 34))
    bd.rounded_rectangle([3, 3, pw - 3, body.height - 3], radius=rad - 3, outline=(86, 92, 140), width=3)
    m = Image.new("L", (iw, shot.height), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, iw, shot.height], radius=int(pw * 0.105), fill=255)
    body.paste(shot, (bezel, bezel), m)
    shadowed_paste(img, body, (w - pw + int(w * 0.04), top), blur=34, opacity=150, offset=(0, 24))


def place_person(img, cut, w, h, mode):
    cut = cut.crop(cut.getbbox())
    if mode == "hero":
        sc = min(h * 0.60 / cut.height, w * 0.98 / cut.width)
        cut = cut.resize((int(cut.width * sc), int(cut.height * sc)), Image.LANCZOS)
        pos = ((w - cut.width) // 2, h - cut.height + int(h * 0.01))
    else:
        sc = h * 0.44 / cut.height
        cut = cut.resize((int(cut.width * sc), int(cut.height * sc)), Image.LANCZOS)
        pos = (-int(w * 0.05), h - cut.height + int(h * 0.01))
    shadowed_paste(img, cut, pos, blur=26, opacity=110, offset=(8, 10))


def pills(img, items, w, h):
    """Zoomcar-style callout pills overlapping the phone's lower-left edge."""
    d = ImageDraw.Draw(img)
    fs = int(w * 0.036)
    pad = int(w * 0.028)
    ph = int(fs * 2.1)
    y = int(h * 0.74)
    for i, text in enumerate(items):
        tw = int(d.textlength(text, font=font(fs, HEAVY)))
        pw_ = tw + ph + pad * 2
        x = int(w * (0.03 + 0.045 * (i % 2)))
        layer = Image.new("RGBA", (pw_, ph), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.rounded_rectangle([0, 0, pw_ - 1, ph - 1], radius=ph // 2, fill=(255, 255, 255, 255))
        cr = int(ph * 0.34)
        cx, cy = pad + cr, ph // 2
        ld.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=MINT + (255,))
        ld.line([(cx - cr * 0.5, cy), (cx - cr * 0.12, cy + cr * 0.42), (cx + cr * 0.52, cy - cr * 0.36)],
                fill=(6, 10, 92, 255), width=max(3, int(cr * 0.28)), joint="curve")
        ld.text((pad * 2 + cr * 2, ph // 2), text, font=font(fs, HEAVY), fill=(6, 10, 92), anchor="lm")
        shadowed_paste(img, layer, (x, y), blur=18, opacity=140, offset=(0, 10))
        y += int(ph * 1.35)


def install():
    """Copy finished slides to where store.config.json / Play Console uploads expect them."""
    import shutil
    targets = {
        "apple-iphone-6.9": os.path.join(ROOT, "store/apple/screenshot/en-US/APP_IPHONE_67"),
        "google-play-phone": os.path.join(ROOT, "store/google-play/phone"),
    }
    for folder, dest in targets.items():
        os.makedirs(dest, exist_ok=True)
        for f in sorted(os.listdir(os.path.join(OUT, folder))):
            shutil.copy2(os.path.join(OUT, folder, f), os.path.join(dest, f))
        print("installed", folder, "->", os.path.relpath(dest, ROOT))


def build():
    for folder, (w, h) in SIZES.items():
        os.makedirs(os.path.join(OUT, folder), exist_ok=True)
        for s in SLIDES:
            img = background(w, h).convert("RGBA")
            y = draw_head(img, s, w, h)
            decorations(img, w, h, s["screen"] is None)
            if s["screen"]:
                phone(img, s["screen"], w, h, int(y + h * 0.015), s.get("crop", 1.0))
            cut = cutout(s["n"])
            if s.get("pills") and cut is None:
                pills(img, s["pills"], w, h)
            if cut is not None:
                place_person(img, draw_markup(cut, s["n"]), w, h, s["who"])
            img.convert("RGB").save(os.path.join(OUT, folder, f"{s['n']}-{w}x{h}.png"), optimize=True)
            print(folder, s["n"], "person" if cut is not None else "NO PHOTO")


if __name__ == "__main__":
    import sys
    build()
    if "--install" in sys.argv:
        install()
