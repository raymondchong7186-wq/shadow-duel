"""Generate 64x64 Street Fighter arcade-style pixel sprites, VFX, neon dojo street stage, and PWA icons."""

from pathlib import Path
import math
import sys

if __name__ == "__main__" and "--if-stale" in sys.argv:
    scripts = Path(__file__).resolve().parent
    assets = scripts.parent / "public" / "assets"
    outputs = [assets / (name + ".png") for name in (
        "char_ryu_style", "char_ken_style", "char_crow_style", "char_chun_style",
        "char_titan_style", "bg_arena", "sky_touch", "harbour", "vfx_sheet", "icon-192", "icon-512")]
    sources = [*scripts.glob("*.py"), *scripts.glob("skyline/*.png")]
    if all(p.exists() for p in outputs):
        if min(p.stat().st_mtime for p in outputs) >= max(p.stat().st_mtime for p in sources):
            sys.exit(0)
        from importlib.util import find_spec
        if not find_spec("PIL"):
            print("Pillow unavailable; using bundled artwork.")
            sys.exit(0)

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)

OUTLINE = (14, 16, 26, 255)
WHITE = (248, 250, 252, 255)

def build_character_sheets():
    if __package__:
        from .fighter_art import build_character_sheets as render
    else:
        from fighter_art import build_character_sheets as render
    render(ASSETS)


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
            for j, col in enumerate([(240,61,25,205),(255,151,32,240),(255,243,144,255)]):
                r=28-j*4-s
                a=-80+s*54+j*14
                d.arc((32-r,32-r,32+r,32+r),a,a+230-34*j,fill=col,width=6-j)
                d.arc((32-r,32-r,32+r,32+r),a+245,a+295,fill=col,width=3-j)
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
            # A single bright contact, then separate into tapering rays.
            for n in range(10):
                a = n * math.pi / 5 + 0.26
                r = min(31, (17 if n % 2 else 9) + 5*s)
                inner = 2 + s*5
                x, y = math.cos(a), math.sin(a)
                w = 4-s
                d.polygon([(32+x*inner-y*w,32+y*inner+x*w),
                           (32+x*r,32+y*r),
                           (32+x*inner+y*w,32+y*inner-x*w)],
                          fill=(255, 227 if n%2 else 145, 67, 255-s*46))
            if s < 2:
                r = 9-5*s
                d.ellipse((32-r,32-r,32+r,32+r), fill=WHITE)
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
            for n in range(9):
                x=32+(n-4)*(3+s)
                y=34-(n%3)*3-s*(n%4)
                r=5+n%3-s
                d.ellipse((x-r,y-r,x+r,y+r),fill=(183,181,222,165-s*40))
            d.ellipse((5-s,31,59+s,42),outline=(255,231,180,230-s*58),width=2)
        put_frame(20 + i, draw_dust)

    # 24..27: Super Art Hyper Beam / Burst
    for i in range(4):
        def draw_super(d, s=i):
            d.ellipse((9,7,62,56),fill=(31,103,238,180))
            d.ellipse((17,12,61,51),fill=(73,203,254,230))
            for j in range(7):
                y=14+j*6
                x=(s*7+j*19)%23
                d.polygon([(x,y),(42,y-5),(50,y+6)],fill=(91,215,252,220))
            d.ellipse((23,19,57,45),fill=WHITE)
            d.polygon([(0,32),(38,22),(38,42)],fill=WHITE)
            d.arc((5,5,62,58),-62+s*12,75+s*12,fill=WHITE,width=2)
        put_frame(24 + i, draw_super)

    # 28..31: Drive Reversal Push Shockwave
    for i in range(4):
        def draw_rev(d, s=i):
            r = 10 + s * 6
            d.ellipse((32 - r, 32 - r, 32 + r, 32 + r), outline=(45, 212, 191, 240), width=4)
        put_frame(28 + i, draw_rev)

    sheet.save(ASSETS / "vfx_sheet.png")


def build_neon_arena_bg():
    if __package__:
        from .arena import bake
    else:
        from arena import bake
    bake(ASSETS)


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
