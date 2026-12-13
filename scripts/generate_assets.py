"""Generate 64x64 Street Fighter arcade-style pixel sprites, VFX, neon dojo street stage, and PWA icons."""

from pathlib import Path
import math
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

OUTLINE = (14, 16, 26, 255)
WHITE = (248, 250, 252, 255)

FIGHTER_PROFILES = {
    "char_ryu_style": {
        "skin": (244, 198, 160, 255),
        "skin_shade": (205, 152, 118, 255),
        "gi": (241, 245, 249, 255),
        "gi_shade": (186, 198, 214, 255),
        "pants": (241, 245, 249, 255),
        "pants_shade": (176, 190, 208, 255),
        "belt": (26, 28, 38, 255),
        "hair": (48, 32, 24, 255),
        "headband": (239, 68, 68, 255),
        "gloves": (220, 38, 38, 255),
        "boots": (244, 198, 160, 255),
        "aura": (56, 189, 248, 255),
        "bulky": 1.0,
        "sleeves": False,
        "hair_type": "ryu",
    },
    "char_ken_style": {
        "skin": (246, 202, 164, 255),
        "skin_shade": (208, 155, 120, 255),
        "gi": (220, 38, 38, 255),
        "gi_shade": (153, 27, 27, 255),
        "pants": (220, 38, 38, 255),
        "pants_shade": (153, 27, 27, 255),
        "belt": (24, 24, 34, 255),
        "hair": (250, 204, 21, 255),
        "headband": None,
        "gloves": (249, 115, 22, 255),
        "boots": (246, 202, 164, 255),
        "aura": (249, 115, 22, 255),
        "bulky": 1.0,
        "sleeves": False,
        "hair_type": "ken",
    },
    "char_chun_style": {
        "skin": (250, 212, 182, 255),
        "skin_shade": (214, 166, 134, 255),
        "gi": (14, 165, 233, 255),
        "gi_shade": (3, 105, 161, 255),
        "pants": (30, 41, 59, 255),
        "pants_shade": (15, 23, 42, 255),
        "belt": (250, 204, 21, 255),
        "hair": (30, 24, 38, 255),
        "headband": (248, 250, 252, 255),
        "gloves": (120, 72, 42, 255),
        "boots": (241, 245, 249, 255),
        "aura": (34, 211, 238, 255),
        "bulky": 0.92,
        "sleeves": True,
        "hair_type": "buns",
    },
    "char_titan_style": {
        "skin": (214, 146, 102, 255),
        "skin_shade": (168, 106, 68, 255),
        "gi": (214, 146, 102, 255),
        "gi_shade": (168, 106, 68, 255),
        "pants": (220, 38, 38, 255),
        "pants_shade": (153, 27, 27, 255),
        "belt": (250, 204, 21, 255),
        "hair": (34, 24, 22, 255),
        "headband": None,
        "gloves": (234, 179, 8, 255),
        "boots": (220, 38, 38, 255),
        "aura": (245, 158, 11, 255),
        "bulky": 1.24,
        "sleeves": False,
        "hair_type": "mohawk",
    },
    "char_crow_style": {
        "skin": (236, 192, 162, 255),
        "skin_shade": (192, 144, 116, 255),
        "gi": (59, 28, 96, 255),
        "gi_shade": (36, 16, 62, 255),
        "pants": (24, 28, 44, 255),
        "pants_shade": (14, 16, 28, 255),
        "belt": (34, 211, 238, 255),
        "hair": (22, 24, 34, 255),
        "headband": (147, 51, 234, 255),
        "gloves": (34, 211, 238, 255),
        "boots": (51, 65, 85, 255),
        "aura": (168, 85, 247, 255),
        "bulky": 0.98,
        "sleeves": False,
        "hair_type": "hood",
    },
}


def add_pixel_outline(img: Image.Image) -> Image.Image:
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


def capsule(d: ImageDraw.ImageDraw, p1, p2, r: float, color):
    x1, y1 = p1
    x2, y2 = p2
    d.line((x1, y1, x2, y2), fill=color, width=max(2, int(round(r * 2))))
    d.ellipse((x1 - r, y1 - r, x1 + r, y1 + r), fill=color)
    d.ellipse((x2 - r, y2 - r, x2 + r, y2 + r), fill=color)


def draw_fighter_frame(prof: dict, pose: str, phase: int) -> Image.Image:
    """Draw articulated 64x64 arcade fighter facing RIGHT with proportional 1:5.5 head-to-body ratio."""
    im = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    b = prof["bulky"]

    if pose == "knockdown":
        capsule(d, (10, 56), (34, 56), 5.0 * b, prof["gi"])
        capsule(d, (33, 56), (54, 57), 4.0 * b, prof["pants"])
        d.ellipse((6, 49, 16, 58), fill=prof["skin"])
        d.ellipse((5, 48, 14, 54), fill=prof["hair"])
        return add_pixel_outline(im)

    # Joint coordinates (feet anchored around y=59, head around y=14..22)
    hip = [28, 39]
    sh = [30, 25]
    hd = [32, 17]

    lf_knee = [21, 48]
    lf_foot = [17, 58]
    rf_knee = [37, 48]
    rf_foot = [40, 58]

    la_elb = [24, 31]
    la_hand = [29, 28]
    ra_elb = [35, 31]
    ra_hand = [41, 25]

    bob = 1 if (pose == "idle" and phase in (1, 2)) else 0
    if pose == "idle":
        hip[1] += bob
        sh[1] += bob
        hd[1] += bob
        la_hand[1] += bob
        ra_hand[1] += bob
    elif pose == "walk":
        step = [-5, 0, 5, 0][phase % 4]
        lf_foot[0] += step
        rf_foot[0] -= step
        lf_knee[0] += step // 2
        rf_knee[0] -= step // 2
        hip[1] += abs(step) // 4
        sh[1] += abs(step) // 4
        hd[1] += abs(step) // 4
    elif pose == "crouch":
        hip = [27, 47]
        sh = [30, 35]
        hd = [33, 27]
        lf_knee = [20, 51]
        lf_foot = [17, 58]
        rf_knee = [38, 50]
        rf_foot = [40, 58]
        la_elb = [26, 39]
        la_hand = [33, 36]
        ra_elb = [34, 39]
        ra_hand = [41, 35]
    elif pose == "block_stand":
        sh = [28, 26]
        hd = [29, 18]
        la_elb = [33, 30]
        la_hand = [36, 20]
        ra_elb = [35, 31]
        ra_hand = [38, 21]
    elif pose == "block_crouch":
        hip = [26, 48]
        sh = [28, 36]
        hd = [30, 28]
        lf_knee = [19, 51]
        rf_knee = [37, 50]
        la_elb = [32, 39]
        la_hand = [35, 29]
        ra_elb = [34, 40]
        ra_hand = [37, 30]
    elif pose == "jump":
        hip = [29, 32]
        sh = [31, 20]
        hd = [33, 12]
        lf_knee = [24, 39]
        lf_foot = [20, 46]
        rf_knee = [39, 36]
        rf_foot = [37, 45]
        la_elb = [24, 24]
        la_hand = [29, 19]
        ra_elb = [36, 23]
        ra_hand = [41, 17]
    elif pose == "air_atk":
        hip = [26, 32]
        sh = [24, 21]
        hd = [25, 14]
        lf_knee = [19, 39]
        lf_foot = [16, 45]
        rf_knee = [40, 37]
        rf_foot = [53, 45]
        la_elb = [19, 25]
        la_hand = [15, 21]
        ra_elb = [31, 23]
        ra_hand = [38, 21]
    elif pose == "lp":
        if phase == 0:
            sh = [29, 25]
            ra_elb = [23, 29]
            ra_hand = [29, 27]
        else:
            sh = [33, 25]
            hd = [35, 17]
            ra_elb = [42, 24]
            ra_hand = [55, 24]
            la_elb = [25, 29]
            la_hand = [31, 28]
    elif pose == "hk":
        if phase == 0:
            sh = [27, 25]
            rf_knee = [35, 36]
            rf_foot = [33, 45]
        else:
            hip = [26, 38]
            sh = [21, 25]
            hd = [20, 17]
            lf_knee = [23, 49]
            lf_foot = [21, 58]
            rf_knee = [39, 28]
            rf_foot = [55, 20]
            la_elb = [17, 28]
            la_hand = [15, 22]
            ra_elb = [28, 28]
            ra_hand = [32, 33]
    elif pose == "sweep":
        if phase == 0:
            hip = [25, 47]
            sh = [26, 36]
            hd = [28, 28]
        else:
            hip = [22, 51]
            sh = [19, 41]
            hd = [20, 34]
            lf_knee = [16, 55]
            lf_foot = [13, 59]
            rf_knee = [38, 56]
            rf_foot = [56, 58]
            la_elb = [14, 46]
            la_hand = [11, 52]
            ra_elb = [26, 44]
            ra_hand = [31, 47]
    elif pose == "skill1":
        sh = [34, 26]
        hd = [35, 18]
        la_elb = [42, 27]
        la_hand = [52, 26]
        ra_elb = [43, 28]
        ra_hand = [54, 27]
        if phase == 1:
            d.ellipse((50, 20, 62, 32), fill=prof["aura"])
            d.ellipse((53, 23, 59, 29), fill=WHITE)
    elif pose == "skill2":
        hip = [30, 30 if phase == 1 else 40]
        sh = [32, 18 if phase == 1 else 28]
        hd = [33, 10 if phase == 1 else 20]
        lf_knee = [26, 42]
        lf_foot = [24, 52]
        rf_knee = [37, 36]
        rf_foot = [36, 46]
        ra_elb = [38, 12 if phase == 1 else 24]
        ra_hand = [41, 4 if phase == 1 else 18]
        if phase == 1:
            d.ellipse((35, 2, 47, 14), fill=prof["aura"])
    elif pose == "super":
        sh = [35, 25]
        hd = [37, 17]
        la_elb = [44, 26]
        la_hand = [56, 25]
        ra_elb = [45, 27]
        ra_hand = [57, 26]
        for a in range(0, 360, 45):
            rad = math.radians(a + phase * 22)
            ax = int(sh[0] + math.cos(rad) * 18)
            ay = int(sh[1] + 8 + math.sin(rad) * 18)
            d.ellipse((ax - 2, ay - 2, ax + 2, ay + 2), fill=prof["aura"])
    elif pose == "hit":
        hip = [28, 39]
        sh = [23, 26]
        hd = [20, 18]
        la_elb = [17, 23]
        la_hand = [14, 17]
        ra_elb = [29, 25]
        ra_hand = [34, 19]
    elif pose == "getup":
        hip = [27, 45]
        sh = [29, 34]
        hd = [31, 26]
        lf_knee = [20, 52]
        lf_foot = [18, 58]
        rf_knee = [37, 48]
        rf_foot = [39, 58]
    elif pose == "victory":
        ra_elb = [36, 17]
        ra_hand = [38, 8 if phase == 1 else 11]

    # --- Draw Back Arm & Back Leg ---
    arm_col = prof["gi_shade"] if prof["sleeves"] else prof["skin_shade"]
    capsule(d, sh, la_elb, 3.0 * b, arm_col)
    capsule(d, la_elb, la_hand, 2.7 * b, prof["skin_shade"])
    d.ellipse((la_hand[0] - 3, la_hand[1] - 3, la_hand[0] + 3, la_hand[1] + 3), fill=prof["gloves"])

    capsule(d, hip, lf_knee, 4.2 * b, prof["pants_shade"])
    capsule(d, lf_knee, lf_foot, 3.5 * b, prof["pants_shade"])
    d.rectangle((lf_foot[0] - 3, lf_foot[1] - 2, lf_foot[0] + 5, lf_foot[1] + 2), fill=prof["boots"])

    # --- Torso ---
    torso_w = 5.6 * b
    capsule(d, (sh[0] - 1, sh[1] + 2), (hip[0], hip[1] - 1), torso_w, prof["gi"])
    # Chest muscle / lapel shading
    d.line((sh[0] + 2, sh[1] + 2, hip[0] + 1, hip[1] - 2), fill=prof["gi_shade"], width=2)
    # Belt + sash tail
    d.rectangle((hip[0] - int(5 * b), hip[1] - 3, hip[0] + int(5 * b), hip[1]), fill=prof["belt"])
    d.line((hip[0] - 4, hip[1], hip[0] - 9, hip[1] + 7), fill=prof["belt"], width=2)

    # --- Front Leg ---
    capsule(d, hip, rf_knee, 4.4 * b, prof["pants"])
    capsule(d, rf_knee, rf_foot, 3.6 * b, prof["pants"])
    d.rectangle((rf_foot[0] - 3, rf_foot[1] - 2, rf_foot[0] + 6, rf_foot[1] + 2), fill=prof["boots"])

    # --- Head & Hair ---
    hx, hy = hd
    d.ellipse((hx - 5, hy - 6, hx + 5, hy + 5), fill=prof["skin"])
    # Jaw shade & determined eye
    d.rectangle((hx + 1, hy - 2, hx + 4, hy), fill=WHITE)
    d.point((hx + 3, hy - 1), fill=OUTLINE)

    ht = prof["hair_type"]
    if ht == "ryu":
        d.chord((hx - 6, hy - 8, hx + 6, hy + 1), 170, 360, fill=prof["hair"])
        d.polygon([(hx - 5, hy - 4), (hx - 2, hy - 9), (hx + 1, hy - 5), (hx + 4, hy - 9), (hx + 5, hy - 3)], fill=prof["hair"])
        # Red headband + trailing tails
        d.rectangle((hx - 5, hy - 4, hx + 5, hy - 2), fill=prof["headband"])
        wave = 2 if (phase % 2 == 0) else 0
        d.line((hx - 5, hy - 3, hx - 13, hy - 1 + wave), fill=prof["headband"], width=2)
        d.line((hx - 5, hy - 2, hx - 11, hy + 2 - wave), fill=prof["headband"], width=2)
    elif ht == "ken":
        d.polygon([(hx - 7, hy - 2), (hx - 5, hy - 9), (hx - 1, hy - 10), (hx + 3, hy - 9), (hx + 6, hy - 4)], fill=prof["hair"])
        d.rectangle((hx - 6, hy - 2, hx - 3, hy + 4), fill=prof["hair"])
    elif ht == "buns":
        d.ellipse((hx - 5, hy - 7, hx + 5, hy), fill=prof["hair"])
        d.ellipse((hx - 8, hy - 8, hx - 2, hy - 2), fill=prof["headband"])
        d.ellipse((hx + 1, hy - 9, hx + 6, hy - 3), fill=prof["headband"])
    elif ht == "mohawk":
        d.polygon([(hx - 3, hy - 4), (hx, hy - 10), (hx + 3, hy - 4)], fill=prof["hair"])
        d.rectangle((hx - 2, hy + 2, hx + 4, hy + 5), fill=prof["hair"])
    elif ht == "hood":
        d.ellipse((hx - 6, hy - 8, hx + 5, hy + 3), fill=prof["gi"])
        d.rectangle((hx, hy - 3, hx + 5, hy + 1), fill=(15, 23, 42, 255))
        d.line((hx + 1, hy - 1, hx + 4, hy - 1), fill=prof["gloves"], width=2)

    # --- Front Arm ---
    front_arm = prof["gi"] if prof["sleeves"] else prof["skin"]
    capsule(d, sh, ra_elb, 3.2 * b, front_arm)
    capsule(d, ra_elb, ra_hand, 2.8 * b, prof["skin"])
    d.ellipse((ra_hand[0] - 3, ra_hand[1] - 3, ra_hand[0] + 4, ra_hand[1] + 4), fill=prof["gloves"])

    # Speed slash trail on kicks/punches
    if pose in ("lp", "hk", "sweep", "air_atk") and phase == 1:
        tx, ty = (ra_hand if pose == "lp" else rf_foot)
        d.arc((tx - 12, ty - 8, tx + 6, ty + 8), 280, 80, fill=WHITE, width=2)

    return add_pixel_outline(im)


def build_character_sheets():
    layout = [
        ("idle", 0), ("idle", 1), ("idle", 2), ("idle", 3),
        ("walk", 0), ("walk", 1), ("walk", 2), ("walk", 3),
        ("crouch", 0), ("crouch", 1), ("block_stand", 0), ("block_crouch", 0),
        ("jump", 0), ("air_atk", 1), ("lp", 0), ("lp", 1),
        ("hk", 0), ("hk", 1), ("sweep", 0), ("sweep", 1),
        ("skill1", 0), ("skill1", 1), ("skill2", 0), ("skill2", 1),
        ("super", 0), ("super", 1), ("hit", 0), ("hit", 1),
        ("knockdown", 0), ("getup", 0), ("victory", 0), ("victory", 1),
    ]
    for key, prof in FIGHTER_PROFILES.items():
        sheet = Image.new("RGBA", (512, 256), (0, 0, 0, 0))
        for idx, (pose, phase) in enumerate(layout):
            col = idx % 8
            row = idx // 8
            frame = draw_fighter_frame(prof, pose, phase)
            sheet.paste(frame, (col * 64, row * 64))
        sheet.save(ASSETS / f"{key}.png")


def build_vfx_sheet():
    sheet = Image.new("RGBA", (512, 256), (0, 0, 0, 0))

    def put_frame(idx: int, draw_fn):
        im = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        draw_fn(ImageDraw.Draw(im))
        sheet.paste(im, ((idx % 8) * 64, (idx // 8) * 64))

    # 0..3: Hadouken energy wave
    for i in range(4):
        def draw_wave(d, s=i):
            d.ellipse((12, 14, 54, 50), fill=(56, 189, 248, 220))
            d.ellipse((20, 20, 48, 44), fill=(186, 230, 253, 245))
            d.ellipse((28, 25, 44, 39), fill=WHITE)
            d.line((4, 24 + s * 2, 18, 24 + s * 2), fill=(56, 189, 248, 200), width=4)
            d.line((6, 38 - s * 2, 18, 38 - s * 2), fill=(186, 230, 253, 200), width=4)
        put_frame(i, draw_wave)

    # 4..7: Flame kick burst
    for i in range(4):
        def draw_flame(d, s=i):
            d.ellipse((10, 12, 54, 52), fill=(234, 88, 12, 210))
            d.ellipse((18, 18, 46, 46), fill=(249, 115, 22, 240))
            d.arc((10, 12, 54, 52), s * 60, s * 60 + 180, fill=(254, 240, 138, 255), width=5)
        put_frame(4 + i, draw_flame)

    # 8..11: Rapid cyan kick slashes
    for i in range(4):
        def draw_kicks(d, s=i):
            y_off = (s - 1.5) * 8
            d.polygon([(8, 32 + y_off), (56, 26 + y_off), (52, 36 + y_off)], fill=(34, 211, 238, 235))
            d.polygon([(16, 20 - y_off), (58, 18 - y_off), (50, 26 - y_off)], fill=WHITE)
        put_frame(8 + i, draw_kicks)

    # 12..15: Hit Impact Sparks (Warm Gold/Orange)
    for i in range(4):
        def draw_hit(d, s=i):
            r = 12 + s * 5
            d.line((32 - r, 32, 32 + r, 32), fill=(253, 224, 71, 255), width=5)
            d.line((32, 32 - r, 32, 32 + r), fill=(249, 115, 22, 255), width=5)
            d.ellipse((24, 24, 40, 40), fill=WHITE)
        put_frame(12 + i, draw_hit)

    # 16..19: Blue Block Guard Shield Sparks (Classic Street Fighter!)
    for i in range(4):
        def draw_block(d, s=i):
            r = 14 + s * 4
            d.ellipse((32 - r, 32 - r, 32 + r, 32 + r), outline=(56, 189, 248, 255), width=5)
            d.arc((32 - r + 5, 32 - r + 5, 32 + r - 5, 32 + r - 5), 300, 60, fill=WHITE, width=4)
        put_frame(16 + i, draw_block)

    # 20..23: Ground dust / sweep shock
    for i in range(4):
        def draw_dust(d, s=i):
            a = max(60, 220 - s * 45)
            d.ellipse((12 - s * 2, 42 - s * 2, 52 + s * 2, 60), fill=(203, 213, 225, a))
        put_frame(20 + i, draw_dust)

    # 24..27: Super Art Hyper Beam / Burst
    for i in range(4):
        def draw_super(d, s=i):
            d.rectangle((0, 14, 64, 50), fill=(56, 189, 248, 230))
            d.rectangle((0, 22 + (s % 2) * 2, 64, 42 - (s % 2) * 2), fill=WHITE)
        put_frame(24 + i, draw_super)

    # 28..31: Drive Reversal Push Shockwave
    for i in range(4):
        def draw_rev(d, s=i):
            r = 10 + s * 6
            d.ellipse((32 - r, 32 - r, 32 + r, 32 + r), outline=(45, 212, 191, 240), width=4)
        put_frame(28 + i, draw_rev)

    sheet.save(ASSETS / "vfx_sheet.png")


def build_neon_arena_bg():
    """Create 1440x720 Arcade Neon Dojo / Street Fighter night plaza stage (floor at y=610)."""
    w, h = 1440, 720
    img = Image.new("RGBA", (w, h), (10, 12, 26, 255))
    d = ImageDraw.Draw(img)

    # Deep arcade night sky gradient
    for y in range(470):
        t = y / 470.0
        r = int(12 + t * 28)
        g = int(14 + t * 22)
        b = int(38 + t * 48)
        d.line((0, y, w, y), fill=(r, g, b, 255))

    # Distant city skyline & arcade buildings
    buildings = [
        (0, 160, 170, (18, 22, 44, 255)), (160, 120, 320, (22, 26, 52, 255)),
        (330, 190, 500, (16, 20, 40, 255)), (510, 110, 680, (24, 28, 56, 255)),
        (700, 175, 890, (18, 22, 44, 255)), (900, 130, 1080, (22, 26, 52, 255)),
        (1090, 165, 1260, (16, 20, 42, 255)), (1270, 125, 1440, (20, 24, 48, 255)),
    ]
    for x0, top, x1, col in buildings:
        d.rectangle((x0, top, x1, 475), fill=col)
        # Lit windows
        for wy in range(top + 20, 450, 28):
            for wx in range(x0 + 18, x1 - 18, 26):
                if (wx * 7 + wy * 3) % 5 != 0:
                    d.rectangle((wx, wy, wx + 10, wy + 14), fill=(251, 191, 36, 170) if (wx + wy) % 2 == 0 else (56, 189, 248, 160))

    # Glowing Neon Arcade Shop Signs & Paper Lanterns
    for sx, col in ((220, (236, 72, 153, 255)), (710, (34, 211, 238, 255)), (1180, (249, 115, 22, 255))):
        d.rectangle((sx - 75, 290, sx + 75, 355), fill=(15, 23, 42, 255), outline=col, width=4)
        d.rectangle((sx - 62, 305, sx + 62, 340), outline=WHITE, width=2)

    # Dojo Timber Wall & Street Rail behind fighters (y = 445..520)
    d.rectangle((0, 450, w, 530), fill=(32, 30, 48, 255))
    d.rectangle((0, 450, w, 460), fill=(249, 115, 22, 210))
    for rx in range(50, w, 160):
        d.rectangle((rx - 8, 455, rx + 8, 535), fill=(58, 42, 36, 255))
        # Red arcade lantern glow
        d.ellipse((rx - 14, 385, rx + 14, 425), fill=(239, 68, 68, 255), outline=(250, 204, 21, 255), width=2)

    # Crisp Single-Plane Street Fighter Floor (y = 530..720, fighter feet stand at y = 610)
    for y in range(530, h):
        t = (y - 530) / (h - 530)
        r = int(52 - t * 18)
        g = int(56 - t * 18)
        b = int(76 - t * 20)
        d.line((0, y, w, y), fill=(r, g, b, 255))

    # Crisp perspective tiles on floor
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for lx in range(-200, w + 400, 140):
        bx = int(w / 2 + (lx - w / 2) * 1.4)
        od.line((lx, 530, bx, h), fill=(94, 108, 148, 110), width=2)
    od.line((0, 610, w, 610), fill=(56, 189, 248, 120), width=3)
    od.line((0, 530, w, 530), fill=(249, 115, 22, 180), width=3)
    img = Image.alpha_composite(img, overlay)

    img.save(ASSETS / "bg_arena.png")


def build_pwa_icons():
    for size in (192, 512):
        im = Image.new("RGBA", (size, size), (12, 16, 32, 255))
        d = ImageDraw.Draw(im)
        pad = size // 10
        d.rounded_rectangle((pad, pad, size - pad, size - pad), radius=size // 5, fill=(24, 30, 56, 255), outline=(239, 68, 68, 255), width=max(4, size // 28))
        cx, cy = size // 2, size // 2
        r = size // 3
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(239, 68, 68, 255))
        # Iconic bold fist silhouette
        fw = r // 2
        d.rounded_rectangle((cx - fw, cy - fw + 6, cx + fw, cy + fw + 6), radius=fw // 3, fill=WHITE)
        d.rectangle((cx - fw + 4, cy - fw - 4, cx + fw - 4, cy - fw + 10), fill=(250, 204, 21, 255))
        im.save(ASSETS / f"icon-{size}.png")


if __name__ == "__main__":
    build_character_sheets()
    build_vfx_sheet()
    build_neon_arena_bg()
    build_pwa_icons()
    print("Generated 64x64 Street Fighter arcade pixel assets successfully.")
