"""Generate pixel-art ninja sprite sheets, VFX sheets, arena background, and PWA icons."""

from pathlib import Path
import math
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

OUTLINE = (18, 20, 32, 255)
SKIN = (252, 214, 178, 255)
SKIN_SHADE = (224, 175, 138, 255)
EYE_BLACK = (20, 22, 34, 255)
EYE_RED = (239, 40, 56, 255)
WHITE = (248, 250, 252, 255)


CHARACTER_STYLES = {
    "char_naruto_style": {
        "hair": (252, 211, 56, 255),
        "hair_shade": (217, 154, 22, 255),
        "hair_style": "spiky",
        "headband": (37, 99, 235, 255),
        "headband_plate": (203, 213, 225, 255),
        "top": (249, 115, 22, 255),
        "top_accent": (30, 41, 59, 255),
        "pants": (249, 115, 22, 255),
        "belt": (241, 245, 249, 255),
        "aura": (56, 189, 248, 255),
        "eye": EYE_BLACK,
        "extra": "whiskers",
    },
    "char_sasuke_style": {
        "hair": (24, 30, 52, 255),
        "hair_shade": (14, 18, 34, 255),
        "hair_style": "duckbutt",
        "headband": (30, 41, 59, 255),
        "headband_plate": (203, 213, 225, 255),
        "top": (37, 74, 178, 255),
        "top_accent": (248, 250, 252, 255),
        "pants": (226, 232, 240, 255),
        "belt": (147, 51, 234, 255),
        "aura": (96, 165, 250, 255),
        "eye": EYE_RED,
        "extra": "katana",
    },
    "char_minato_style": {
        "hair": (253, 224, 71, 255),
        "hair_shade": (234, 179, 8, 255),
        "hair_style": "long_spiky",
        "headband": (30, 58, 138, 255),
        "headband_plate": (226, 232, 240, 255),
        "top": (248, 250, 252, 255),
        "top_accent": (239, 68, 68, 255),
        "pants": (30, 58, 138, 255),
        "belt": (250, 204, 21, 255),
        "aura": (253, 224, 71, 255),
        "eye": EYE_BLACK,
        "extra": "cloak",
    },
    "char_guy_style": {
        "hair": (22, 24, 32, 255),
        "hair_shade": (10, 12, 18, 255),
        "hair_style": "bowl",
        "headband": (220, 38, 38, 255),
        "headband_plate": (203, 213, 225, 255),
        "top": (22, 163, 74, 255),
        "top_accent": (15, 81, 50, 255),
        "pants": (22, 163, 74, 255),
        "belt": (239, 68, 68, 255),
        "aura": (239, 68, 68, 255),
        "eye": EYE_BLACK,
        "extra": "brows",
    },
    "char_gaara_style": {
        "hair": (185, 28, 44, 255),
        "hair_shade": (127, 29, 29, 255),
        "hair_style": "short_spiky",
        "headband": (100, 116, 139, 255),
        "headband_plate": (203, 213, 225, 255),
        "top": (127, 29, 45, 255),
        "top_accent": (241, 245, 249, 255),
        "pants": (51, 24, 34, 255),
        "belt": (234, 179, 8, 255),
        "aura": (234, 179, 8, 255),
        "eye": EYE_BLACK,
        "extra": "gourd",
    },
}


def px(img: Image.Image, x: int, y: int, color):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), color)


def rect(img: Image.Image, x0: int, y0: int, x1: int, y1: int, color):
    for yy in range(y0, y1 + 1):
        for xx in range(x0, x1 + 1):
            px(img, xx, yy, color)


def add_outline(img: Image.Image) -> Image.Image:
    w, h = img.size
    out = img.copy()
    src = img.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] > 200:
                        out.putpixel((x, y), OUTLINE)
                        break
    return out


def draw_ninja_frame(style: dict, pose: str, phase: int) -> Image.Image:
    """Draw a 32x32 pixel-art ninja facing RIGHT, then upscale cleanly to 64x64."""
    c = Image.new("RGBA", (32, 32), (0, 0, 0, 0))

    # Ground knockdown pose
    if pose == "knockdown":
        rect(c, 5, 25, 24, 28, style["top"])
        rect(c, 4, 24, 10, 29, SKIN)
        rect(c, 3, 23, 9, 26, style["hair"])
        rect(c, 16, 25, 27, 28, style["pants"])
        c = add_outline(c)
        return c.resize((64, 64), Image.Resampling.NEAREST)

    # Offsets per pose
    hx, hy = 15, 7
    bx, by = 14, 15
    lean = 0
    bob = 0

    if pose == "idle":
        bob = 1 if phase in (1, 2) else 0
        hy += bob
        by += bob
    elif pose == "run":
        lean = 3
        bob = 1 if phase % 2 == 1 else 0
        hx += lean
        bx += 1
        hy += 2 + bob
        by += 1 + bob
    elif pose in ("atk1", "atk2", "atk3", "atk4", "atk5"):
        lean = 2 if phase == 1 else 0
        hx += lean
        bx += lean // 2
        if pose == "atk3" and phase == 1:
            hy -= 2
            by -= 2
    elif pose in ("skill1", "skill2", "ultimate"):
        lean = 2
        hx += lean
        bx += 1
        if pose == "ultimate":
            hy -= 1
            by -= 1
    elif pose == "hit":
        hx -= 2
        bx -= 1
        hy += 1
    elif pose == "getup":
        hy += 4
        by += 4

    # Optional gourd on back for Gaara style
    if style["extra"] == "gourd":
        rect(c, bx - 6, by - 2, bx - 2, by + 6, (194, 154, 108, 255))
        rect(c, bx - 5, by - 4, bx - 3, by - 2, (161, 122, 78, 255))

    # Optional cloak tail for Minato style
    if style["extra"] == "cloak":
        tail = -3 if pose == "run" else -1
        rect(c, bx - 5 + tail, by + 1, bx + 2, by + 9, style["top"])
        rect(c, bx - 5 + tail, by + 7, bx + 2, by + 9, style["top_accent"])

    # Legs
    if pose == "run":
        stride = [-3, 0, 3, 1][phase % 4]
        # Back leg
        rect(c, bx - 2 - stride // 2, by + 7, bx + 1 - stride // 2, by + 13, style["pants"])
        rect(c, bx - 2 - stride // 2, by + 13, bx + 2 - stride // 2, by + 14, EYE_BLACK)
        # Front leg
        rect(c, bx + 1 + stride, by + 7, bx + 4 + stride, by + 12, style["pants"])
        rect(c, bx + 2 + stride, by + 12, bx + 5 + stride, by + 13, EYE_BLACK)
    elif pose in ("atk2", "atk4", "atk5") and phase == 1:
        # Kick extension
        rect(c, bx - 1, by + 7, bx + 2, by + 14, style["pants"])
        rect(c, bx + 2, by + 4, bx + 11, by + 7, style["pants"])
        rect(c, bx + 10, by + 4, bx + 12, by + 7, EYE_BLACK)
    else:
        rect(c, bx - 2, by + 7, bx + 1, by + 14, style["pants"])
        rect(c, bx + 2, by + 7, bx + 5, by + 14, style["pants"])
        rect(c, bx - 2, by + 13, bx + 1, by + 14, EYE_BLACK)
        rect(c, bx + 2, by + 13, bx + 6, by + 14, EYE_BLACK)

    # Torso
    rect(c, bx - 2, by, bx + 4, by + 7, style["top"])
    rect(c, bx - 2, by + 5, bx + 4, by + 6, style["belt"])
    rect(c, bx, by + 1, bx + 3, by + 3, style["top_accent"])

    # Back arm / iconic run sweep
    if pose == "run":
        rect(c, bx - 7, by + 1, bx - 1, by + 3, style["top"])
        rect(c, bx - 9, by + 2, bx - 7, by + 4, SKIN)
        # Second arm trailing slightly higher
        rect(c, bx - 6, by - 1, bx - 1, by + 1, style["top"])
    elif pose in ("atk1", "atk3") and phase == 1:
        # Forward punch / slash
        rect(c, bx + 3, by + 1, bx + 11, by + 3, style["top"])
        rect(c, bx + 11, by + 1, bx + 13, by + 3, SKIN)
        if style["extra"] == "katana":
            rect(c, bx + 12, by - 2, bx + 15, by + 2, WHITE)
    elif pose in ("skill1", "skill2", "ultimate"):
        # Thrusting energy arm forward
        rect(c, bx + 3, by + 1, bx + 10, by + 3, style["top"])
        rect(c, bx + 10, by + 1, bx + 12, by + 3, SKIN)
        # Aura energy at hand
        aura_r = 3 if pose == "ultimate" else 2
        for dy in range(-aura_r, aura_r + 1):
            for dx in range(-aura_r, aura_r + 1):
                if dx * dx + dy * dy <= aura_r * aura_r:
                    col = WHITE if (dx == 0 and dy == 0) else style["aura"]
                    px(c, bx + 13 + dx, by + 2 + dy, col)
    elif pose == "hit":
        rect(c, bx - 4, by - 1, bx - 1, by + 3, SKIN)
        rect(c, bx + 4, by + 1, bx + 7, by + 4, SKIN)
    elif pose == "victory":
        rect(c, bx + 3, by - 5, bx + 5, by + 1, style["top"])
        rect(c, bx + 3, by - 7, bx + 5, by - 5, SKIN)
    else:
        rect(c, bx - 4, by + 1, bx - 2, by + 5, style["top"])
        rect(c, bx + 4, by + 1, bx + 6, by + 5, style["top"])
        rect(c, bx + 4, by + 5, bx + 6, by + 6, SKIN)

    # Head & Face
    rect(c, hx - 3, hy, hx + 3, hy + 6, SKIN)
    rect(c, hx - 3, hy + 5, hx + 2, hy + 6, SKIN_SHADE)
    # Eye facing right
    px(c, hx + 1, hy + 3, style["eye"])
    px(c, hx + 2, hy + 3, WHITE if style["eye"] == EYE_BLACK else style["eye"])
    if style["extra"] == "brows":
        rect(c, hx, hy + 2, hx + 3, hy + 2, EYE_BLACK)
    elif style["extra"] == "whiskers":
        px(c, hx - 1, hy + 4, SKIN_SHADE)
        px(c, hx + 1, hy + 5, SKIN_SHADE)

    # Headband + fluttering tail
    rect(c, hx - 4, hy, hx + 3, hy + 1, style["headband"])
    rect(c, hx + 1, hy, hx + 3, hy + 1, style["headband_plate"])
    tail_wave = 1 if (phase % 2 == 0) else 0
    rect(c, hx - 7, hy + tail_wave, hx - 4, hy + 1 + tail_wave, style["headband"])
    if pose == "run":
        rect(c, hx - 10, hy + 1, hx - 7, hy + 2, style["headband"])

    # Hair silhouettes
    hair = style["hair"]
    hshade = style["hair_shade"]
    hs = style["hair_style"]
    if hs == "spiky":
        rect(c, hx - 4, hy - 3, hx + 3, hy - 1, hair)
        px(c, hx - 4, hy - 4, hair)
        px(c, hx - 1, hy - 4, hair)
        px(c, hx + 2, hy - 4, hair)
        px(c, hx + 4, hy - 2, hair)
        px(c, hx - 4, hy - 1, hshade)
    elif hs == "duckbutt":
        rect(c, hx - 5, hy - 3, hx + 3, hy - 1, hair)
        rect(c, hx - 6, hy - 4, hx - 3, hy - 2, hair)
        px(c, hx + 3, hy + 1, hair)
        px(c, hx + 3, hy + 2, hair)
    elif hs == "long_spiky":
        rect(c, hx - 4, hy - 3, hx + 3, hy - 1, hair)
        px(c, hx - 3, hy - 4, hair)
        px(c, hx, hy - 4, hair)
        px(c, hx + 3, hy - 3, hair)
        rect(c, hx + 2, hy + 1, hx + 3, hy + 5, hair)
    elif hs == "bowl":
        rect(c, hx - 4, hy - 3, hx + 3, hy - 1, hair)
        rect(c, hx - 4, hy - 1, hx - 3, hy + 3, hair)
        px(c, hx + 2, hy - 3, WHITE)
    elif hs == "short_spiky":
        rect(c, hx - 4, hy - 3, hx + 3, hy - 1, hair)
        px(c, hx - 2, hy - 4, hair)
        px(c, hx + 1, hy - 4, hair)

    # Aura ring for ultimate pose
    if pose == "ultimate":
        for a in range(0, 360, 45):
            rad = math.radians(a + phase * 22)
            ax = int(round(bx + 1 + math.cos(rad) * 11))
            ay = int(round(by + 2 + math.sin(rad) * 10))
            px(c, ax, ay, style["aura"])

    c = add_outline(c)
    return c.resize((64, 64), Image.Resampling.NEAREST)


def build_character_sheets():
    """Create 512x256 (8x4 of 64x64) sprite sheets for all 5 characters."""
    layout = [
        ("idle", 0), ("idle", 1), ("idle", 2), ("idle", 3),
        ("run", 0), ("run", 1), ("run", 2), ("run", 3),
        ("atk1", 0), ("atk1", 1), ("atk2", 0), ("atk2", 1),
        ("atk3", 0), ("atk3", 1), ("atk4", 0), ("atk4", 1),
        ("atk5", 0), ("atk5", 1), ("skill1", 0), ("skill1", 1),
        ("skill2", 0), ("skill2", 1), ("ultimate", 0), ("ultimate", 1),
        ("hit", 0), ("hit", 1), ("knockdown", 0), ("getup", 0),
        ("victory", 0), ("victory", 1), ("idle", 0), ("run", 2),
    ]
    for key, style in CHARACTER_STYLES.items():
        sheet = Image.new("RGBA", (512, 256), (0, 0, 0, 0))
        for idx, (pose, phase) in enumerate(layout):
            col = idx % 8
            row = idx // 8
            frame = draw_ninja_frame(style, pose, phase)
            sheet.paste(frame, (col * 64, row * 64))
        sheet.save(ASSETS / f"{key}.png")


def build_vfx_sheet():
    """Create 512x256 (8x4 of 64x64) pixel VFX sprite sheet."""
    sheet = Image.new("RGBA", (512, 256), (0, 0, 0, 0))

    def put_frame(idx: int, draw_fn):
        im = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
        draw_fn(im)
        im = im.resize((64, 64), Image.Resampling.NEAREST)
        sheet.paste(im, ((idx % 8) * 64, (idx // 8) * 64))

    # 0: Substitution wooden log
    def draw_log(im):
        rect(im, 8, 12, 23, 25, (146, 94, 48, 255))
        rect(im, 10, 14, 21, 16, (217, 173, 114, 255))
        rect(im, 9, 18, 22, 18, (104, 64, 30, 255))
        rect(im, 9, 22, 22, 22, (104, 64, 30, 255))
        rect(im, 13, 19, 15, 21, (104, 64, 30, 255))
        im_o = add_outline(im)
        im.paste(im_o, (0, 0))

    put_frame(0, draw_log)

    # 1..4: Smoke puff expanding
    for i, r in enumerate((5, 9, 12, 14)):
        def draw_smoke(im, rad=r, step=i):
            d = ImageDraw.Draw(im)
            alpha = max(60, 235 - step * 48)
            col = (240, 245, 252, alpha)
            d.ellipse((16 - rad, 16 - rad, 16 + rad, 16 + rad), fill=col)
            d.ellipse((16 - rad - 2, 13 - rad // 2, 16, 19 + rad // 2), fill=col)
            d.ellipse((16, 13 - rad // 2, 16 + rad + 2, 19 + rad // 2), fill=col)
        put_frame(1 + i, draw_smoke)

    # 5..7: Hit sparks
    for i in range(3):
        def draw_spark(im, step=i):
            d = ImageDraw.Draw(im)
            s = 7 + step * 3
            col = (255, 235, 130, 255 - step * 50)
            d.line((16 - s, 16, 16 + s, 16), fill=col, width=2)
            d.line((16, 16 - s, 16, 16 + s), fill=col, width=2)
            d.line((16 - s // 2, 16 - s // 2, 16 + s // 2, 16 + s // 2), fill=WHITE, width=1)
            d.line((16 - s // 2, 16 + s // 2, 16 + s // 2, 16 - s // 2), fill=WHITE, width=1)
        put_frame(5 + i, draw_spark)

    # 8..11: Rasengan blue chakra spiral
    for i in range(4):
        def draw_rasengan(im, rot=i):
            d = ImageDraw.Draw(im)
            d.ellipse((4, 4, 28, 28), fill=(56, 189, 248, 210))
            d.ellipse((8, 8, 24, 24), fill=(186, 230, 253, 240))
            d.ellipse((12, 12, 20, 20), fill=WHITE)
            a0 = rot * 45
            d.arc((5, 5, 27, 27), a0, a0 + 130, fill=WHITE, width=2)
        put_frame(8 + i, draw_rasengan)

    # 12..15: Chidori lightning bolts
    for i in range(4):
        def draw_bolt(im, seed=i):
            d = ImageDraw.Draw(im)
            pts = [(2, 16), (9, 10 + (seed % 2) * 8), (16, 18 - (seed % 2) * 6), (23, 9 + seed * 2), (30, 16)]
            d.line(pts, fill=(96, 165, 250, 255), width=3)
            d.line(pts, fill=WHITE, width=1)
        put_frame(12 + i, draw_bolt)

    # 16..19: Fireball
    for i in range(4):
        def draw_fire(im, step=i):
            d = ImageDraw.Draw(im)
            d.ellipse((3, 5, 28, 27), fill=(234, 88, 12, 230))
            d.ellipse((7, 8, 25, 24), fill=(249, 115, 22, 245))
            d.ellipse((11 + (step % 2), 11, 22, 21), fill=(254, 240, 138, 255))
        put_frame(16 + i, draw_fire)

    # 20..23: Flying Raijin Kunai + gold flash
    for i in range(4):
        def draw_kunai(im, step=i):
            d = ImageDraw.Draw(im)
            if step < 2:
                d.polygon([(28, 16), (17, 12), (17, 20)], fill=(203, 213, 225, 255))
                d.line((6, 16, 17, 16), fill=(250, 204, 21, 255), width=2)
                d.ellipse((3, 13, 7, 19), outline=(250, 204, 21, 255), width=1)
            else:
                d.line((4, 16, 28, 16), fill=(253, 224, 71, 240), width=4)
                d.line((16, 4, 16, 28), fill=WHITE, width=2)
        put_frame(20 + i, draw_kunai)

    # 24..27: Sand swirl / vortex
    for i in range(4):
        def draw_sand(im, step=i):
            d = ImageDraw.Draw(im)
            d.ellipse((3, 14, 29, 28), fill=(194, 154, 92, 220))
            d.polygon([(8, 20), (14, 5 + step), (19, 20)], fill=(234, 194, 120, 245))
            d.polygon([(14, 22), (21, 8 + (step % 2)), (26, 22)], fill=(180, 135, 72, 245))
        put_frame(24 + i, draw_sand)

    # 28..31: White Tiger Air Cannon
    for i in range(4):
        def draw_tiger(im, step=i):
            d = ImageDraw.Draw(im)
            d.ellipse((2, 4, 30, 28), fill=(224, 242, 254, 220))
            d.ellipse((6, 7, 27, 25), fill=WHITE)
            d.polygon([(19, 10), (24, 6), (25, 13)], fill=(56, 189, 248, 255))
            d.polygon([(19, 22), (24, 26), (25, 19)], fill=(56, 189, 248, 255))
            d.rectangle((10, 13, 25, 19), fill=(186, 230, 253, 240))
        put_frame(28 + i, draw_tiger)

    sheet.save(ASSETS / "vfx_sheet.png")


def build_arena_bg():
    """Create 1440x720 2.5D Konoha Dusk Training / Final Valley stage."""
    w, h = 1440, 720
    img = Image.new("RGBA", (w, h), (15, 23, 42, 255))
    d = ImageDraw.Draw(img)

    # Dusk sky gradient (0..340)
    for y in range(340):
        t = y / 340.0
        r = int(28 + t * 185)
        g = int(34 + t * 88)
        b = int(78 + t * 28)
        d.line((0, y, w, y), fill=(r, g, b, 255))

    # Glowing setting sun
    d.ellipse((620, 70, 820, 270), fill=(253, 186, 116, 230))
    d.ellipse((650, 100, 790, 240), fill=(254, 240, 138, 255))

    # Distant Valley stone ridge & twin ninja monuments
    d.polygon([(0, 340), (180, 220), (410, 290), (650, 210), (920, 280), (1180, 195), (1440, 310), (1440, 340)], fill=(45, 52, 74, 255))
    # Left & Right stepped ninja statue silhouettes
    for sx, face_dir in ((240, 1), (1200, -1)):
        d.rectangle((sx - 44, 155, sx + 44, 340), fill=(30, 36, 54, 255))
        d.rectangle((sx - 32, 115, sx + 32, 158), fill=(35, 42, 64, 255))
        d.rectangle((sx - 22, 82, sx + 22, 118), fill=(38, 46, 70, 255))
        d.rectangle((sx + (18 * face_dir) - 10, 130, sx + (18 * face_dir) + 10, 146), fill=(52, 62, 92, 255))

    # Midground forest treeline
    for x in range(0, w, 46):
        peak = 295 + (x * 17) % 35
        d.polygon([(x - 26, 395), (x + 20, peak), (x + 66, 395)], fill=(22, 58, 48, 255))

    # Wooden fence & training posts along Z_min boundary (y = 365..400)
    d.rectangle((0, 376, w, 384), fill=(92, 60, 36, 255))
    d.rectangle((0, 390, w, 398), fill=(72, 46, 28, 255))
    for x in range(40, w, 120):
        d.rectangle((x - 8, 342, x + 8, 400), fill=(120, 78, 44, 255))
        d.rectangle((x - 10, 340, x + 10, 348), fill=(146, 98, 56, 255))

    # 2.5D Battle Ground Lane (y = 400..720)
    for y in range(400, h):
        t = (y - 400) / (h - 400)
        r = int(128 - t * 28)
        g = int(98 - t * 22)
        b = int(64 - t * 16)
        d.line((0, y, w, y), fill=(r, g, b, 255))

    # Subtle perspective lane lines via alpha overlay so ground stays 100% opaque
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for lane_y in (445, 505, 575, 650):
        od.line((0, lane_y, w, lane_y), fill=(74, 54, 34, 95), width=2)
    for px_x in range(-200, w + 400, 180):
        top_x = px_x
        bot_x = int(w / 2 + (px_x - w / 2) * 1.45)
        od.line((top_x, 400, bot_x, h), fill=(74, 54, 34, 80), width=2)
    # Subtle earth speckles
    for i in range(160):
        gx = (i * 197 + 43) % w
        gy = 412 + (i * 113 + 19) % 295
        od.rectangle((gx, gy, gx + 4, gy + 2), fill=(86, 62, 38, 110))
    img = Image.alpha_composite(img, overlay)
    d = ImageDraw.Draw(img)

    # Arena grass edge highlight
    d.rectangle((0, 396, w, 404), fill=(52, 110, 56, 255))

    img.save(ASSETS / "bg_arena.png")


def build_pwa_icons():
    """Create 192x192 and 512x512 PWA home-screen icons."""
    for size in (192, 512):
        im = Image.new("RGBA", (size, size), (15, 23, 42, 255))
        d = ImageDraw.Draw(im)
        pad = size // 10
        d.rounded_rectangle((pad, pad, size - pad, size - pad), radius=size // 5, fill=(30, 41, 59, 255), outline=(249, 115, 22, 255), width=max(4, size // 32))
        cx, cy = size // 2, size // 2
        r = size // 3
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(249, 115, 22, 255))
        # Crossed kunai blades silhouette
        w_blade = max(6, size // 22)
        d.line((cx - r // 2, cy + r // 2, cx + r // 2, cy - r // 2), fill=WHITE, width=w_blade)
        d.line((cx - r // 2, cy - r // 2, cx + r // 2, cy + r // 2), fill=(254, 240, 138, 255), width=w_blade)
        d.ellipse((cx - r // 4, cy - r // 4, cx + r // 4, cy + r // 4), fill=(15, 23, 42, 255), outline=WHITE, width=max(2, size // 64))
        im.save(ASSETS / f"icon-{size}.png")


if __name__ == "__main__":
    build_character_sheets()
    build_vfx_sheet()
    build_arena_bg()
    build_pwa_icons()
    print("Generated all pixel sprite sheets, VFX, arena background, and PWA icons successfully.")
