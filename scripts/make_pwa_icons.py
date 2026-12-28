#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""육아온 PWA(웹앱 설치) 아이콘 생성 스크립트 (PIL 전용).

안드로이드 앱(android-app/tools/make_icons.py)의 크림+새싹 런처 아이콘 그림을 그대로 사용해
웹앱 매니페스트·애플 터치 아이콘용 PNG 4종을 만든다.

  assets/icons/icon-180.png          180×180  apple-touch-icon  (꽉 찬 정사각형 · 불투명)
  assets/icons/icon-192.png          192×192  manifest any
  assets/icons/icon-512.png          512×512  manifest any
  assets/icons/icon-512-maskable.png 512×512  manifest maskable (#FFF4E6 배경 · 안전영역 여백 넉넉)

실행:  python3 scripts/make_pwa_icons.py
"""
import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "icons")

CREAM_TOP = (255, 249, 240)     # #FFF9F0
CREAM_BOTTOM = (255, 241, 222)  # #FFF1DE
MASKABLE_BG = (255, 244, 230)   # #FFF4E6
LEAF_RIGHT = (104, 196, 106)    # #68C46A
LEAF_LEFT = (76, 176, 88)       # #4CB058
STEM = (62, 155, 73)            # #3E9B49
VEIN = (56, 140, 66)            # #388C42
HILITE = (146, 218, 132)        # #92DA84


def leaf_polygon(base, angle_deg, length, width, n=90):
    """base에서 angle 방향으로 자라는 잎사귀 폴리곤 (양끝 뾰족, 가운데 둥글)."""
    ang = math.radians(angle_deg)
    ax, ay = math.cos(ang), math.sin(ang)
    px, py = -math.sin(ang), math.cos(ang)
    upper, lower = [], []
    for i in range(n + 1):
        u = i / n
        x = u * length
        half = (width / 2.0) * (math.sin(math.pi * u) ** 0.72)
        upper.append((base[0] + ax * x + px * half, base[1] + ay * x + py * half))
        lower.append((base[0] + ax * x - px * half, base[1] + ay * x - py * half))
    return upper + lower[::-1]


def cubic_points(p0, p1, p2, p3, n=80):
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        x = (mt ** 3) * p0[0] + 3 * (mt ** 2) * t * p1[0] + 3 * mt * (t ** 2) * p2[0] + (t ** 3) * p3[0]
        y = (mt ** 3) * p0[1] + 3 * (mt ** 2) * t * p1[1] + 3 * mt * (t ** 2) * p2[1] + (t ** 3) * p3[1]
        pts.append((x, y))
    return pts


def draw_polyline(draw, pts, width, color):
    for i in range(len(pts) - 1):
        draw.line([pts[i], pts[i + 1]], fill=color, width=width)
    r = width / 2.0
    for p in pts:
        draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)


def make_sprout_master(S=1024):
    """투명 배경 마스터에 새싹만 그린다 (android-app/tools/make_icons.py 와 동일한 그림)."""
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = S / 1024.0

    def sc(v):
        return v * k

    stem = cubic_points(
        (sc(512), sc(792)), (sc(498), sc(688)), (sc(504), sc(566)), (sc(514), sc(430))
    )
    draw_polyline(d, stem, int(sc(40)), STEM)

    r_leaf = leaf_polygon((sc(512), sc(566)), -34, sc(300), sc(168))
    d.polygon(r_leaf, fill=LEAF_RIGHT)
    l_leaf = leaf_polygon((sc(510), sc(470)), -148, sc(268), sc(150))
    d.polygon(l_leaf, fill=LEAF_LEFT)

    r_ang = math.radians(-34)
    r_base = (sc(512), sc(566))
    vein_r = [(r_base[0] + math.cos(r_ang) * sc(300) * t, r_base[1] + math.sin(r_ang) * sc(300) * t) for t in (0.04, 0.78)]
    draw_polyline(d, vein_r, int(sc(13)), VEIN)

    l_ang = math.radians(-148)
    l_base = (sc(510), sc(470))
    vein_l = [(l_base[0] + math.cos(l_ang) * sc(268) * t, l_base[1] + math.sin(l_ang) * sc(268) * t) for t in (0.04, 0.78)]
    draw_polyline(d, vein_l, int(sc(12)), VEIN)

    for base, ang_deg, length, off in ((r_base, -34, sc(300), -sc(22)), (l_base, -148, sc(268), -sc(20))):
        a = math.radians(ang_deg)
        ax, ay = math.cos(a), math.sin(a)
        nx, ny = -math.sin(a), math.cos(a)
        hl = [
            (base[0] + ax * length * t + nx * off, base[1] + ay * length * t + ny * off)
            for t in (0.18, 0.52)
        ]
        draw_polyline(d, hl, int(sc(11)), HILITE)

    hl_stem = cubic_points(
        (sc(500), sc(760)), (sc(490), sc(670)), (sc(494), sc(580)), (sc(500), sc(500))
    )
    draw_polyline(d, hl_stem, int(sc(10)), HILITE)

    return img


def gradient_bg(S, top, bottom):
    bg = Image.new("RGB", (S, S), top)
    d = ImageDraw.Draw(bg)
    for y in range(S):
        t = y / (S - 1)
        col = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        d.line([(0, y), (S, y)], fill=col)
    return bg


def pwa_icon(size, scale, solid_bg=None):
    """꽉 찬 정사각형(불투명) PWA 아이콘. scale = 캔버스 대비 새싹 최대 변 비율."""
    ss = 4
    S = size * ss
    sprout = make_sprout_master(S)
    sprout = sprout.crop(sprout.getbbox())
    sw, sh = sprout.size
    ratio = (S * scale) / max(sw, sh)
    sprout = sprout.resize((max(1, int(sw * ratio)), max(1, int(sh * ratio))), Image.LANCZOS)

    if solid_bg is None:
        canvas = gradient_bg(S, CREAM_TOP, CREAM_BOTTOM).convert("RGBA")
    else:
        canvas = Image.new("RGBA", (S, S), tuple(solid_bg) + (255,))

    x = (S - sprout.width) // 2
    y = (S - sprout.height) // 2 + int(S * 0.01 * (scale / 0.66))
    canvas.alpha_composite(sprout, (x, y))
    return canvas.convert("RGB").resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    targets = [
        ("icon-180.png", 180, 0.66, None),
        ("icon-192.png", 192, 0.66, None),
        ("icon-512.png", 512, 0.66, None),
        ("icon-512-maskable.png", 512, 0.46, MASKABLE_BG),
    ]
    for filename, px, scale, bg in targets:
        img = pwa_icon(px, scale, bg)
        path = os.path.join(OUT, filename)
        img.save(path, optimize=True)
        print("saved", path, img.size, img.mode)


if __name__ == "__main__":
    main()
