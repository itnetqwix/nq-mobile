"""Store slides built from the real homepage film (netqwix-hero-v8-1080.mp4) frames.

Frames live in store-screenshots/real-frames (ffmpeg -ss <t> -frames:v 1). Layout, fonts and gold accent
come from build-store-slides.py. Output: store-screenshots/ceo-5-samples/<name>-1080x1920.png
"""
import importlib.util
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("bss", os.path.join(HERE, "build-store-slides.py"))
bss = importlib.util.module_from_spec(spec)
sys.modules["bss"] = bss
spec.loader.exec_module(bss)

FR = os.path.join(bss.SHOTS, "real-frames")
OUT = os.path.join(bss.SHOTS, "ceo-5-samples")
W, H = 1080, 1920
K = 1.0   # horizontal scale vs the 1080 layout
KV = 1.0  # vertical scale vs the 1920 layout


def set_size(w, h):
    global W, H, K, KV
    W, H, K, KV = w, h, w / 1080, h / 1920


def rounded(im, box, radius):
    c = im.crop(box).convert("RGBA")
    m = Image.new("L", c.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, c.width - 1, c.height - 1], radius=radius, fill=255)
    c.putalpha(m)
    return c


def base(head, sub):
    img = bss.background(W, H)
    top = bss.draw_head(img, dict(head=head, sub=sub), W, H)
    return img, top


def ring(img, cx, cy, r):
    g = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(g).ellipse([cx - r, cy - r, cx + r, cy + r], fill=bss.CIRCLE + (255,))
    img.alpha_composite(g)
    rg = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rr = int(r * 1.045)
    ImageDraw.Draw(rg).ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=bss.GOLD + (170,), width=4)
    img.alpha_composite(rg)

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PAGES = os.path.join(FR, "pages")
LOGO = os.path.join(bss.ROOT, "assets", "netqwix_logo_pdf.png")


def page_html(student, date, topic, notes, frames, ai):
    """One game-plan PDF page (layout follows the real PDF: border, header row, notes, two A|B frames)."""
    blocks = ""
    for n, f in enumerate(frames, 1):
        blocks += f"""<div class="fr"><div class="pair">{f['pair']}</div>
        <div class="tx"><div class="t"><span class="b">{n}</span>{f['title']}</div><div class="d">{f['desc']}</div></div></div>"""
    return f"""<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:P;font-weight:400;src:url('file://{bss.POP}/400Regular/Poppins_400Regular.ttf')}}
@font-face{{font-family:P;font-weight:600;src:url('file://{bss.POP}/600SemiBold/Poppins_600SemiBold.ttf')}}
@font-face{{font-family:P;font-weight:700;src:url('file://{bss.POP}/700Bold/Poppins_700Bold.ttf')}}
*{{box-sizing:border-box;margin:0;padding:0}}html,body{{width:640px;height:840px;background:#fff;font-family:P,sans-serif;color:#10131f}}
.pg{{position:absolute;inset:16px;border:3px solid #1a2f7a;padding:22px 24px}}
.hd{{display:flex;align-items:flex-start;border-bottom:1.5px solid #cfd5e6;padding-bottom:12px}}
.hd div.c{{flex:1}}.k{{font-size:8px;letter-spacing:1px;color:#6b7390;font-weight:600}}.v{{font-size:13px;font-weight:600;margin-top:3px}}
.hd img{{height:38px}}
.nt{{margin-top:12px}}.nt p{{font-size:11.5px;line-height:17px;margin-top:4px;color:#2a3047}}
.fr{{display:flex;gap:14px;margin-top:14px;border:1px solid #dfe3ee;border-radius:10px;padding:10px}}
.pair{{display:flex;flex:0 0 336px;height:262px;border-radius:6px;overflow:hidden;position:relative;background:#222;gap:2px}}
.pair .im{{flex:1;position:relative;overflow:hidden;background-repeat:no-repeat}}
.pair .lab{{position:absolute;left:6px;top:6px;width:17px;height:17px;border-radius:3px;background:#1a2f7a;color:#fff;font-size:10px;font-weight:700;text-align:center;line-height:17px;z-index:3}}
.pair svg{{position:absolute;inset:0;z-index:2}}
.tx{{flex:1;padding-top:2px}}.t{{font-size:14px;font-weight:700;line-height:19px}}.t .b{{display:inline-block;width:18px;height:18px;border-radius:4px;background:#1a2f7a;color:#fff;font-size:11px;text-align:center;line-height:18px;margin-right:8px;vertical-align:1px}}
.d{{font-size:11.5px;line-height:17px;margin-top:8px;color:#2a3047}}
.ft{{position:absolute;bottom:10px;left:0;right:0;text-align:center;font-size:8px;color:#8890a8}}
</style><body><div class="pg"><div class="hd">
<div class="c"><div class="k">STUDENT</div><div class="v">{student}</div></div>
<div class="c"><div class="k">DATE</div><div class="v">{date}</div></div>
<div class="c" style="flex:1.4"><div class="k">TOPIC</div><div class="v">{topic}</div></div>
<img src="file://{LOGO}"></div>
<div class="nt"><div class="k">SESSION NOTES</div><p>{notes}</p></div>{blocks}<div class="ft">1</div></div>"""


def athlete_pair(a, b, pos, size, marks):
    """A|B panel from two athlete photos, cropped with CSS background (size = zoom, pos = focus)."""
    def im(path, lab):
        return f'<div class="im" style="background-image:url(file://{path});background-size:{size};background-position:{pos}"><div class="lab">{lab}</div></div>'
    return im(a, "A") + im(b, "B") + marks


def video_pair(path):
    return f'<div class="im" style="background-image:url(file://{path});background-size:100% 100%;flex:1"></div>'


def render(name, html):
    os.makedirs(PAGES, exist_ok=True)
    hp = os.path.join(PAGES, name + ".html")
    open(hp, "w").write(html)
    png = os.path.join(PAGES, name + ".png")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    "--window-size=640,840", f"--screenshot={png}", "file://" + hp], check=True, capture_output=True)
    return Image.open(png).convert("RGBA")


def make_pages():
    fr = Image.open(os.path.join(FR, "game-plan-pdf-36.0s.png"))
    for i, box in enumerate([(730, 256, 1072, 504), (737, 540, 1086, 794)], 1):
        fr.crop(box).save(os.path.join(FR, f"golf-pair-{i}.png"))
    a = os.path.join(FR, "athlete-a-front-clean.png")
    b = os.path.join(FR, "athlete-coach-front-clean.png")
    ring = '<svg viewBox="0 0 336 262" preserveAspectRatio="none">{}</svg>'
    left = page_html("Michael Carter", "Dec 29, 2026", "Spine angle at the top",
        "Great session, Michael. Today we looked at your spine angle and hip turn compared with the reference swing. Work on the two drills below before we meet again.",
        [dict(pair=video_pair(os.path.join(FR, "golf-pair-1.png")), title="Spine angle at the top",
              desc="Hold this angle through the turn. Keep your head steady and let the hips start the downswing."),
         dict(pair=video_pair(os.path.join(FR, "golf-pair-2.png")), title="Hip rotation",
              desc="Compare your hip turn with the reference. You turn about 10 degrees less. Feel the buckle point away from the target.")], None)
    m1 = ring.format('<circle cx="84" cy="62" r="26" fill="none" stroke="#e53935" stroke-width="3"/><circle cx="252" cy="62" r="26" fill="none" stroke="#e53935" stroke-width="3"/>'
                     '<line x1="74" y1="118" x2="86" y2="180" stroke="#ffc83d" stroke-width="3"/><line x1="242" y1="118" x2="254" y2="180" stroke="#ffc83d" stroke-width="3"/>')
    m2 = ring.format('<line x1="30" y1="150" x2="130" y2="150" stroke="#ffc83d" stroke-width="3"/><line x1="198" y1="150" x2="298" y2="150" stroke="#ffc83d" stroke-width="3"/>'
                     '<circle cx="76" cy="150" r="22" fill="none" stroke="#e53935" stroke-width="3"/><circle cx="246" cy="150" r="22" fill="none" stroke="#e53935" stroke-width="3"/>')
    right = page_html("Taylor Brooks", "Dec 29, 2026", "Set-up and posture",
        "Great session, Taylor. Today we compared your set-up with the reference. Keep your chest tall and your arms relaxed, then work on the two drills below.",
        [dict(pair=athlete_pair(a, b, "50% 4%", "230%", m1), title="Posture at address",
              desc="Keep your chest tall and let your arms hang. Hands stay in front of your belt."),
         dict(pair=athlete_pair(a, b, "50% 62%", "210%", m2), title="Knee flex",
              desc="Soften your knees and keep your weight over the middle of your feet.")], None)
    return render("page-left", left), render("page-right", right)


def webcam():
    """Live lesson slide, phone only (the app listing shows the app, not the laptop site)."""
    img, top = base(["Go back and forth", "{live on webcam}"], "You and your coach, doing the same move at the same time.")
    ring(img, W // 2, int(top + (H - top) * 0.52), int(W * 0.64))
    fr = Image.open(os.path.join(FR, "webcam-same-move-31.0s.png"))
    ph = rounded(fr, (1486, 152, 1888, 996), 70)
    ph_h = H - top - int(60 * K)
    pw = int(ph_h * ph.width / ph.height)
    ph = ph.resize((pw, ph_h), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2.2, percent=90, threshold=2))
    bss.shadow_paste(img, ph, ((W - pw) // 2, top + 20), blur=30, opacity=150)
    for f in [dict(k="chip", fx=0.16, fy=0.50, text="Live webcam"), dict(k="chip", fx=0.84, fy=0.66, text="Coach demonstrates")]:
        bss.place_float(img, f, W, H)
    img.convert("RGB").save(os.path.join(OUT, f"webcam-{W}x{H}.png"), optimize=True)


def locked_phone():
    """Phone crop of the hero film frame with both golfers shown whole (video cells use 'contain' with a
    blurred backdrop, as the laptop view does) and the coach's comparison lines drawn on top (402x844)."""
    fr = Image.open(os.path.join(FR, "locked-25.6s.png")).convert("RGB")
    srcs = [fr.crop((225, 242, 732, 877)), fr.crop((827, 242, 1335, 877))]
    cells = [(1504, 267, 1856, 570), (1504, 573, 1856, 873)]
    out = fr.copy()
    for (x0, y0, x1, y1), src in zip(cells, srcs):
        cw, ch = x1 - x0, y1 - y0
        bg = src.resize((cw, int(src.height * cw / src.width)), Image.LANCZOS)
        bg = bg.crop((0, (bg.height - ch) // 2, cw, (bg.height - ch) // 2 + ch)).filter(ImageFilter.GaussianBlur(14))
        fg = src.resize((int(src.width * ch / src.height), ch), Image.LANCZOS)
        bg.paste(fg, ((cw - fg.width) // 2, 0))
        out.paste(bg, (x0, y0))
        # labels redrawn (the film's own chips are cut off by the new crop)
        ld = ImageDraw.Draw(out)
        ft = bss.pop(700, 11)
        for lx, text in [(x0 + 8, "0.5x"), (x0 + 8 + int(ld.textlength("0.5x", font=ft)) + 22, "Your video" if y0 < 400 else "Reference clip")]:
            tw = ld.textlength(text, font=ft)
            ld.rounded_rectangle([lx, y0 + 8, lx + tw + 14, y0 + 28], radius=6, fill=(32, 38, 58))
            ld.text((lx + 7, y0 + 11), text, font=ft, fill=(255, 255, 255))
            if text == "0.5x":
                pass

    ph = out.crop((1486, 152, 1888, 996)).convert("RGBA")
    S = 4
    ov = Image.new("RGBA", (ph.width * S, ph.height * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    mint, gold = (61, 240, 176, 255), (255, 200, 61, 255)

    def line(a, b, col, w=3, dash=False):
        (x0, y0), (x1, y1) = a, b
        if not dash:
            d.line([x0 * S, y0 * S, x1 * S, y1 * S], fill=col, width=w * S)
            return
        n = int(((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 / 9)
        for i in range(0, n, 2):
            t0, t1 = i / n, min(1, (i + 1) / n)
            d.line([(x0 + (x1 - x0) * t0) * S, (y0 + (y1 - y0) * t0) * S, (x0 + (x1 - x0) * t1) * S, (y0 + (y1 - y0) * t1) * S], fill=col, width=w * S)

    def dot(p, r=5, col=mint):
        d.ellipse([(p[0] - r) * S, (p[1] - r) * S, (p[0] + r) * S, (p[1] + r) * S], fill=col)

    # shared vertical through the hips, then each golfer's spine, head to hip
    line((166, 128), (166, 398), gold, 2, dash=True)
    line((166, 440), (166, 705), gold, 2, dash=True)
    for neck, hip in [((188, 208), (163, 284)), ((190, 516), (160, 580))]:
        line(neck, (hip[0] - 9, hip[1] + 28), mint, 3)
        for p in (neck, hip):
            dot(p)
    ov = ov.resize(ph.size, Image.LANCZOS)
    ph.alpha_composite(ov)
    return ph


def locked():
    """Compare side by side, locked together (phone only). Frame: hero film t=25.6 s, both golfers at the top."""
    img, top = base(["Compare side by side", "{locked together}"], "Your swing and the pro, in step. Slow it down together.")
    ring(img, W // 2, int(top + (H - top) * 0.52), int(W * 0.64))
    ph = rounded(locked_phone(), (0, 0, 402, 844), 70)
    ph_h = H - top - int(60 * K)
    pw = int(ph_h * ph.width / ph.height)
    ph = ph.resize((pw, ph_h), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2.2, percent=90, threshold=2))
    bss.shadow_paste(img, ph, ((W - pw) // 2, top + 20), blur=30, opacity=150)
    for f in [dict(k="chip", fx=0.16, fy=0.50, text="Side by side"), dict(k="chip", fx=0.84, fy=0.64, text="Locked together"),
              dict(k="chip", fx=0.16, fy=0.78, text="Slow motion")]:
        bss.place_float(img, f, W, H)
    img.convert("RGB").save(os.path.join(OUT, f"locked-{W}x{H}.png"), optimize=True)


def gameplan():
    img, top = base(["Leave with", "{a game plan}"], "Coach notes and marked-up frames. Yours to keep.")
    ring(img, W // 2, int(top + (H - top) * 0.50), int(W * 0.64))
    left, right = make_pages()
    pw = int(560 * K)
    for pg, ang, x, y in [(left, 4, int(14 * K), top + int(40 * KV)), (right, -4, W - pw - int(64 * K), top + int(110 * KV))]:
        pg = pg.resize((pw, int(pg.height * pw / pg.width)), Image.LANCZOS)
        pad = Image.new("RGBA", (pw + 120, pg.height + 120), (0, 0, 0, 0))
        pad.alpha_composite(pg, (60, 60))
        rot = pad.rotate(ang, resample=Image.BICUBIC, expand=True)
        bss.shadow_paste(img, rot, (x - 60, y - 60), blur=24, opacity=120)
    ys = top + int(110 * KV) + int(840 * pw / 640) + int(40 * KV)
    for i, t in enumerate(["Coach notes", "Marked-up frames", "Yours to keep"]):
        bss.place_float(img, dict(k="chip", fx=0.5, fy=(ys + int(70 * KV) + i * int(105 * KV)) / H, text=t), W, H)
    img.convert("RGB").save(os.path.join(OUT, f"game-plan-{W}x{H}.png"), optimize=True)


USAGE = os.path.join(bss.SHOTS, "photos", "usage")
DEMO = os.path.join(bss.SHOTS, "demo")
USAGE_SLIDES = [
    dict(n="usage-golf", head=["Film your swing.", "{Your coach} watches"], sub="Prop up your phone at the range and go live.",
         screen="live-lesson-1320x2868.png", pos="tl", cw=330, chips=[("Live from the range", 0.30, 0.80)]),
    dict(n="usage-tennis", head=["Practice anywhere.", "{Coach on call}"], sub="Set your phone on the court. Start in seconds.",
         screen="instant-faces-1320x2868.png", pos="mr", cw=300, chips=[("Start instantly", 0.20, 0.74)]),
    dict(n="usage-yoga", head=["Learn from", "{your living room}"], sub="Live video lessons with an expert, at home.",
         screen="profile-1320x2868.png", pos="br", cw=360, chips=[("Live lessons at home", 0.20, 0.60)]),
]


def clean_photo(name):
    """Gemini photo with the sparkle watermark (bottom right) cloned out with grass/floor from above."""
    im = Image.open(os.path.join(USAGE, f"raw-{name}.png")).convert("RGB")
    w, h = im.size
    bx, by, bw, bh = int(w * 0.83), int(h * 0.88), int(w * 0.16), int(h * 0.11)
    patch = im.crop((bx, by - 140, bx + bw, by - 140 + bh))
    m = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(m).rounded_rectangle([6, 6, bw - 7, bh - 7], radius=18, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(7))
    im.paste(patch, (bx, by), m)
    return im


def usage(spec):
    """A real-use photo (AI generated, no real people) with the app screen the person is looking at."""
    img, top = base(spec["head"], spec["sub"])
    ring(img, W // 2, int(top + (H - top) * 0.52), int(W * 0.64))
    ph = clean_photo(spec["n"].split("-")[1])
    pw = int(W - 120 * K)
    ph_h = int(pw * 4 / 3)
    ph = ph.resize((pw, ph_h), Image.LANCZOS).convert("RGBA")
    m = Image.new("L", ph.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, ph.width - 1, ph.height - 1], radius=int(46 * K), fill=255)
    ph.putalpha(m)
    px, py = (W - pw) // 2, top + int(24 * KV)
    bss.shadow_paste(img, ph, (px, py), blur=30, opacity=150)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([px, py, px + pw, py + ph_h], radius=int(46 * K), outline=bss.GOLD + (255,), width=max(3, int(5 * K)))
    # the app screen, as a phone-like card over the lower right of the photo
    sc = Image.open(os.path.join(DEMO, spec["screen"])).convert("RGB")
    sc = sc.crop((0, 0, sc.width, int(sc.width * 1.55)))
    cw = int(spec.get('cw', 400) * K)
    sc = sc.resize((cw, int(sc.height * cw / sc.width)), Image.LANCZOS).convert("RGBA")
    mm = Image.new("L", sc.size, 0)
    ImageDraw.Draw(mm).rounded_rectangle([0, 0, sc.width - 1, sc.height - 1], radius=int(44 * K), fill=255)
    sc.putalpha(mm)
    frame = Image.new("RGBA", (sc.width + int(24 * K), sc.height + int(24 * K)), (0, 0, 0, 0))
    ImageDraw.Draw(frame).rounded_rectangle([0, 0, frame.width - 1, frame.height - 1], radius=int(54 * K), fill=(14, 20, 50, 255),
                                            outline=bss.GOLD + (255,), width=max(3, int(4 * K)))
    frame.alpha_composite(sc, (int(12 * K), int(12 * K)))
    pos = spec.get("pos", "br")
    if pos == "tl":
        fx, fy = px - int(26 * K), py + int(28 * KV)
    elif pos == "mr":
        fx, fy = px + pw - frame.width + int(26 * K), py + int(ph_h * 0.30)
    else:
        fx, fy = px + pw - frame.width + int(34 * K), py + ph_h - frame.height + int(60 * KV)
    bss.shadow_paste(img, frame, (fx, fy), blur=28, opacity=170)
    for text, cx, cy in spec["chips"]:
        bss.place_float(img, dict(k="chip", fx=cx, fy=(py + ph_h * 0.22) / H if cy < 0 else cy, text=text), W, H)
    img.convert("RGB").save(os.path.join(OUT, f"{spec['n']}-{W}x{H}.png"), optimize=True)


# Phil 2026-12-30: yoga is the live-interaction image for the Apple app (first); webcam (caddy as coach) and golf
# (phone screen faces the camera) are held back until new photos exist (see photos/README-prompts-v4.md).
ORDER = [("real", "usage-yoga"), ("builder", "01-live"), ("real", "locked"), ("real", "game-plan"), ("builder", "04-draw"),
         ("real", "usage-tennis"), ("builder", "03-locker"), ("builder", "11-profile"), ("builder", "09-home"),
         ("builder", "02-find"), ("builder", "10-instant"), ("builder", "05-book"), ("builder", "06-chat")]


def final_set(w, h, folder):
    """The 15 images for the CEO, strongest first: real-film slides, then the app screens."""
    out = os.path.join(bss.SHOTS, folder)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith(".png"):
            os.remove(os.path.join(out, f))
    spec = {s["n"]: s for s in bss.SLIDES}
    for i, (kind, name) in enumerate(ORDER, 1):
        if kind == "builder":
            im = bss.render(spec[name], w, h).convert("RGB")
            label = name.split("-", 1)[1]
        else:
            im = Image.open(os.path.join(OUT, f"{name}-{w}x{h}.png")).convert("RGB")
            label = name
        im.save(os.path.join(out, f"{i:02d}-{label}-{w}x{h}.png"), optimize=True)
        print(folder, i, label)


# Store limits: App Store Connect allows 10 screenshots per device size, Google Play phone allows 8.
# The first N of ORDER are installed; the rest stay only in the ceo-15-final folders.
INSTALL_TARGETS = [
    ("ceo-15-final-apple", "store/apple/screenshot/en-US/APP_IPHONE_67", 10, (1320, 2868)),
    ("ceo-15-final", "store/google-play/phone", 8, (1080, 1920)),
]


def install():
    """Copy the first N images of each CEO set into store/ (flattened RGB, exact size). Nothing is uploaded."""
    import shutil
    root = os.path.dirname(bss.SHOTS)
    for folder, rel, cap, size in INSTALL_TARGETS:
        src = os.path.join(bss.SHOTS, folder)
        dest = os.path.join(root, rel)
        files = sorted(f for f in os.listdir(src) if f.endswith(f"-{size[0]}x{size[1]}.png") and f[:2].isdigit() and f[:2] != "00")[:cap]
        os.makedirs(dest, exist_ok=True)
        for f in os.listdir(dest):
            if f.endswith((".png", ".jpg")):
                os.remove(os.path.join(dest, f))
        for f in files:
            im = Image.open(os.path.join(src, f))
            assert im.size == size, (f, im.size)
            if im.mode != "RGB":  # Apple rejects transparency
                im.convert("RGB").save(os.path.join(dest, f), optimize=True)
            else:
                shutil.copy2(os.path.join(src, f), os.path.join(dest, f))
        print("installed", len(files), folder, "->", rel)


if __name__ == "__main__":
    if "--install-only" in sys.argv:
        install()
        sys.exit(0)
    os.makedirs(OUT, exist_ok=True)
    for w, h, folder in [(1080, 1920, "ceo-15-final"), (1320, 2868, "ceo-15-final-apple")]:
        set_size(w, h)
        webcam()
        locked()
        gameplan()
        for u in USAGE_SLIDES:
            usage(u)
        final_set(w, h, folder)
    print("ok")
    if "--install" in sys.argv:
        install()
