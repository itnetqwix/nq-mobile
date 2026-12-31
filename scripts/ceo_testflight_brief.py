#!/usr/bin/env python3
"""One-page TestFlight brief for the CEO."""

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

OUT = "/Users/kumarsatyam/Desktop/netqwix/nq-mobile/docs/store-and-release/NetQwix_TestFlight_CEO_Brief.pdf"

NAVY = (0, 0, 0.502)
NAVY_DEEP = (0, 0, 0.376)
ACCENT = (0.098, 0.463, 0.824)
INK = (0.094, 0.094, 0.106)
MUTED = (0.322, 0.322, 0.357)
RULE = (0.894, 0.894, 0.910)
SURFACE = (0.980, 0.980, 0.980)
SUBTLE = (0.890, 0.910, 1.0)
WHITE = (1, 1, 1)
CHIP = (0.890, 0.949, 0.992)


def set_fill(c, rgb):
    c.setFillColorRGB(*rgb)


def set_stroke(c, rgb):
    c.setStrokeColorRGB(*rgb)


def wrap(c, text, font, size, max_w):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        trial = w if not cur else f"{cur} {w}"
        if c.stringWidth(trial, font, size) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_header(c, w, h):
    set_fill(c, NAVY)
    c.rect(0, h - 52, w, 52, fill=1, stroke=0)
    set_fill(c, ACCENT)
    c.rect(0, h - 55, w, 3, fill=1, stroke=0)

    set_fill(c, WHITE)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(28, h - 24, "NetQwix")
    c.setFont("Helvetica", 8.5)
    set_fill(c, (0.75, 0.82, 1.0))
    c.drawString(28, h - 40, "TestFlight review  ·  one page for leadership")

    set_fill(c, WHITE)
    c.setFont("Helvetica-Bold", 10)
    c.drawRightString(w - 28, h - 22, "Latest iPhone build")
    c.setFont("Helvetica", 8)
    set_fill(c, (0.75, 0.82, 1.0))
    c.drawRightString(w - 28, h - 38, "One Enthusiast account + one Expert account")
    return h - 68


def section_label(c, x, y, title):
    set_fill(c, NAVY)
    c.setFont("Helvetica-Bold", 8.4)
    c.drawString(x, y, title.upper())
    set_stroke(c, ACCENT)
    c.setLineWidth(1.4)
    c.line(x, y - 3, x + 36, y - 3)
    return y - 14


def bullet(c, x, y, text, max_w, size=7.3, leading=9.4, bold=False):
    set_fill(c, ACCENT)
    c.circle(x + 2.2, y + 2.0, 1.15, fill=1, stroke=0)
    set_fill(c, INK)
    font = "Helvetica-Bold" if bold else "Helvetica"
    lines = wrap(c, text, font, size, max_w - 10)
    c.setFont(font, size)
    for i, line in enumerate(lines):
        c.drawString(x + 9, y - i * leading, line)
    return y - max(leading, len(lines) * leading)


def heading(c, x, y, text):
    set_fill(c, NAVY)
    c.setFont("Helvetica-Bold", 7.8)
    c.drawString(x, y, text)
    return y - 10.2


def chip_row(c, x, y, items, max_w):
    cx, cy = x, y
    c.setFont("Helvetica", 6.6)
    gap = 4
    for item in items:
        tw = c.stringWidth(item, "Helvetica", 6.6) + 10
        if cx + tw > x + max_w:
            cx = x
            cy -= 12
        set_fill(c, CHIP)
        c.roundRect(cx, cy - 2, tw, 11, 2, fill=1, stroke=0)
        set_fill(c, ACCENT)
        c.drawString(cx + 5, cy + 1.2, item)
        cx += tw + gap
    return cy - 14


def card(c, x, y, w, h, fill=SURFACE):
    set_fill(c, fill)
    set_stroke(c, RULE)
    c.setLineWidth(0.6)
    c.roundRect(x, y - h, w, h, 5, fill=1, stroke=1)


def build():
    c = canvas.Canvas(OUT, pagesize=letter)
    c.setTitle("NetQwix TestFlight — CEO review brief")
    c.setAuthor("NetQwix")
    c.setSubject("One-page TestFlight walkthrough for leadership review")
    w, h = letter
    y = draw_header(c, w, h)

    # What's new — 4 tiles
    y = section_label(c, 28, y, "What we shipped")
    tiles = [
        (
            "Looks like one product",
            "Home, Sessions, Chats, Account, Friends, Wallet, Videos and Settings now share one look. The side menu and Account tab go to the same places.",
        ),
        (
            "Book a coach, clearly",
            "Browse and compare Experts. Book ahead or go instant. See the total, promo, clips, and cancellation rules before you pay. Then rebook, reschedule, or add to calendar.",
        ),
        (
            "Live lesson is the core",
            "Coach marks up the swing, takes screenshots, writes notes, and leaves a game plan. Extend the session, rejoin if the call drops, then rate, tip, and keep the report.",
        ),
        (
            "Locker, wallet, trust",
            "Videos, recordings, and game-plan PDFs in one locker. Record a clip in-app. Wallet: funds, cards, PIN, Expert payouts. Privacy, Face ID, pause or delete account.",
        ),
    ]
    gap = 6
    tw = (w - 56 - 3 * gap) / 4
    th = 78
    for i, (title, body) in enumerate(tiles):
        x = 28 + i * (tw + gap)
        card(c, x, y, tw, th, SUBTLE if i % 2 == 0 else SURFACE)
        set_fill(c, NAVY)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawString(x + 7, y - 13, title)
        set_fill(c, INK)
        c.setFont("Helvetica", 6.7)
        by = y - 24
        for line in wrap(c, body, "Helvetica", 6.7, tw - 14):
            c.drawString(x + 7, by, line)
            by -= 8.4
    y -= th + 12

    # How to move
    y = section_label(c, 28, y, "How the app is organized")
    set_fill(c, INK)
    c.setFont("Helvetica", 7.4)
    c.drawString(28, y, "Bottom tabs always visible:")
    y = chip_row(
        c,
        148,
        y - 1,
        ["Home", "Sessions", "Chats", "Account"],
        420,
    )
    y += 2
    set_fill(c, MUTED)
    c.setFont("Helvetica", 7.1)
    nav_lines = wrap(
        c,
        "Side menu (swipe from the left): Book Expert, Friends, NQ Community, Videos, Game Plans, Session Recordings, Saved Sessions, Practice and Insights (Experts), Contact us.  Account tab holds Wallet, settings, invite, storage, security, help and legal. Tap the avatar on Home to open it.",
        "Helvetica",
        7.1,
        w - 56,
    )
    for line in nav_lines:
        c.drawString(28, y, line)
        y -= 9.2
    y -= 4

    # Two columns
    col_gap = 10
    left_x = 28
    col_w = (w - 56 - col_gap) / 2
    right_x = left_x + col_w + col_gap
    col_top = y
    col_h = y - 152

    card(c, left_x, col_top + 6, col_w, col_h + 8)
    card(c, right_x, col_top + 6, col_w, col_h + 8)

    # LEFT — Enthusiast
    ly = heading(c, left_x + 8, col_top - 6, "Enthusiast  —  tap through these pages")
    ly = heading(c, left_x + 8, ly + 1, "First launch")
    for t in [
        "Splash, intro slides, then Get started.",
        "Sign in: email, Google, or Apple. Also try Sign up, forgot password.",
        "Legal: terms, privacy, cookie policy.",
    ]:
        ly = bullet(c, left_x + 8, ly, t, col_w - 18)

    ly = heading(c, left_x + 8, ly - 1, "Home → find a coach → book")
    for t in [
        "Home: continue-where-you-left-off, suggested Experts, favorites.",
        "Tap an Expert → profile (bio, ratings, media). Compare 2+ coaches.",
        "Book ahead: length + day/time → review (promo, clips) → pay → confirmed. Add to calendar. Read the cancellation policy.",
        "Instant: pick duration → pay → wait for the Expert to accept.",
        "Book Expert is also in the side menu (search + filters).",
    ]:
        ly = bullet(c, left_x + 8, ly, t, col_w - 18)

    ly = heading(c, left_x + 8, ly - 1, "Sessions  ·  Upcoming / Completed / Cancelled")
    for t in [
        "Open a session: Join or Rejoin, reschedule, cancel, rebook, rate, tip, report an issue, open the game plan.",
    ]:
        ly = bullet(c, left_x + 8, ly, t, col_w - 18)

    ly = heading(c, left_x + 8, ly - 1, "Live lesson  (most important)")
    for t in [
        "Lobby (camera/mic) → both on video. Coach draws on the swing.",
        "Take a screenshot, add a label/note. Open the game-plan / notes panel.",
        "Extend the session (wallet PIN if asked). Leave and Rejoin.",
        "After: rate, optional tip, game plan. Recording shows later under Session Recordings.",
    ]:
        ly = bullet(c, left_x + 8, ly, t, col_w - 18)

    ly = heading(c, left_x + 8, ly - 1, "Chats · Friends · Community")
    for t in [
        "Chats: search, open a thread, archived chats.",
        "Friends tabs: Friends, Requests, Sent, Share clips, Invite. Open a friend.",
        "NQ Community filters: All / Experts / Enthusiasts / Online / Friends.",
    ]:
        ly = bullet(c, left_x + 8, ly, t, col_w - 18)

    ly = heading(c, left_x + 8, ly - 1, "Locker · Wallet · Account")
    for t in [
        "Videos (Mine / Library). Game Plans. Session Recordings. Saved Sessions.",
        "Record a clip: library → camera → label → upload or share.",
        "Wallet: balance, add funds, activity, cards, auto top-up, PIN, points.",
        "Account: scroll every section — profile, invite, storage, security (devices, Face ID), privacy, notifications, appearance, time zone, help, legal, sign out, pause or delete.",
    ]:
        ly = bullet(c, left_x + 8, ly, t, col_w - 18)

    # RIGHT — Expert extras + short path
    ry = heading(c, right_x + 8, col_top - 6, "Expert extras  —  same app, plus these")
    ry = heading(c, right_x + 8, ry + 1, "After sign-up (new Expert)")
    for t in [
        "Complete profile (certificates / work / education — can skip).",
        "Verify contact + photo. Pending review, or use an already-approved test account.",
        "Coach agreement is under Account → legal.",
    ]:
        ry = bullet(c, right_x + 8, ry, t, col_w - 18)

    ry = heading(c, right_x + 8, ry - 1, "Home and Sessions")
    for t in [
        "Online toggle. Today’s schedule. Pending requests — accept or decline.",
        "Payout setup banner if Stripe is not finished.",
        "Join the live lesson as the coach. Manage weekly availability from Account → Expert settings.",
    ]:
        ry = bullet(c, right_x + 8, ry, t, col_w - 18)

    ry = heading(c, right_x + 8, ry - 1, "Live lesson as coach")
    for t in [
        "Draw on the swing. Capture screenshots and fill details.",
        "Build the game plan (notes + marked-up frames) the student keeps.",
        "End early if needed; retry a recording upload if it fails. Check reviews and tips after.",
    ]:
        ry = bullet(c, right_x + 8, ry, t, col_w - 18)

    ry = heading(c, right_x + 8, ry - 1, "Expert-only pages")
    for t in [
        "Enthusiasts — people you have coached.",
        "Practice session (if the locker plan includes it).",
        "Library submissions — clips sent to the NetQwix library.",
        "Insights — views, bookings, earnings, growth tips. Reviews from the rating chip.",
        "Account → Expert: availability, promo codes, billing.",
        "Wallet extras: Stripe Connect, earnings, withdraw.",
    ]:
        ry = bullet(c, right_x + 8, ry, t, col_w - 18)

    ry = heading(c, right_x + 8, ry - 1, "Website (optional, 3 minutes)")
    for t in [
        "Same booking, live lesson, recordings, wallet, insights, and legal pages — so web and app feel like one company.",
    ]:
        ry = bullet(c, right_x + 8, ry, t, col_w - 18)

    # Footer band
    foot_top = 84
    set_fill(c, NAVY)
    c.rect(0, 0, w, foot_top, fill=1, stroke=0)
    set_fill(c, ACCENT)
    c.rect(0, foot_top, w, 3, fill=1, stroke=0)

    set_fill(c, WHITE)
    c.setFont("Helvetica-Bold", 8)
    c.drawString(28, 68, "If time is short  —  20 minutes")
    c.setFont("Helvetica", 7.1)
    set_fill(c, (0.82, 0.88, 1.0))
    c.drawString(
        28,
        54,
        "Enthusiast (10 min):  Home  →  Book Expert  →  finish a scheduled booking  →  Sessions  →  Wallet  →  Account (scroll)  →  Friends  →  Videos  →  Game Plans",
    )
    c.drawString(
        28,
        41,
        "Expert (10 min):  Home (go online, pending requests)  →  accept  →  join live lesson  →  screenshot + notes + game plan  →  end call  →  Insights  →  Wallet earnings / Stripe",
    )

    set_fill(c, WHITE)
    c.setFont("Helvetica-Bold", 8)
    c.drawString(28, 22, "These must work")
    set_fill(c, (0.85, 0.92, 1.0))
    c.setFont("Helvetica", 7.2)
    c.drawString(
        118,
        22,
        "Sign in   ·   Book a lesson   ·   Join a live lesson   ·   Wallet add-funds / PIN   ·   Game plan after the call   ·   Play a recording",
    )

    page_count = c.getPageNumber()
    c.save()
    return page_count


if __name__ == "__main__":
    pages = build()
    print(f"Wrote {OUT} ({pages} page)")
