#!/usr/bin/env python3
"""육아온 런처 아이콘 생성 스크립트 (PIL 전용, 외부 의존성 없음).

- res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png        (48~192px, 둥근 사각형 크림 배경 + 새싹)
- res/mipmap-*/ic_launcher_round.png                                   (원형)
- res/mipmap-*/ic_launcher_foreground.png                              (적응형 아이콘 전경, 108dp 캔버스)
"""
import math
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "res")

CREAM_TOP = (255, 249, 240)     # #FFF9F0
CREAM_BOTTOM = (255, 241, 222)  # #FFF1DE
LEAF_RIGHT = (104, 196, 106)    # #68C46A
LEAF_LEFT = (76, 176, 88)       # #4CB058
STEM = (62, 155, 73)            # #3E9B49
VEIN = (56, 140, 66)            # #388C42
HILITE = (146, 218, 132)        # #92DA84


def rot(px, py, ang):
    c, s = math.cos(ang), math.sin(ang)
    return (px * c - py * s, px * s + py * c)


def leaf_polygon(base, angle_deg, length, width, n=90):
    """base에서 angle 방향으로 자라는 잎사귀 폴리곤 (양끝 뾰족, 가운데 둥글)."""
    ang = math.radians(angle_deg)
    ax, ay = math.cos(ang), math.sin(ang)          # 잎 축
    px, py = -math.sin(ang), math.cos(ang)         # 잎 축 수직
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
    # 이음매(조인트)를 둥글게 메워 곡선이 끊겨 보이지 않게 한다.
    r = width / 2.0
    for p in pts:
        draw.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)


def make_sprout_master(S=1024):
    """투명 배경 1024 마스터에 새싹만 그린다."""
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = S / 1024.0

    def sc(v):
        return v * k

    # 줄기 (살짝 S자 곡선)
    stem = cubic_points(
        (sc(512), sc(792)), (sc(498), sc(688)), (sc(504), sc(566)), (sc(514), sc(430))
    )
    draw_polyline(d, stem, int(sc(40)), STEM)

    # 오른쪽 잎 (밝은 초록) — 줄기 위쪽에서 오른쪽 위로
    r_leaf = leaf_polygon((sc(512), sc(566)), -34, sc(300), sc(168))
    d.polygon(r_leaf, fill=LEAF_RIGHT)
    # 왼쪽 잎 (진한 초록) — 오른쪽 잎보다 살짝 위에서 왼쪽 위로
    l_leaf = leaf_polygon((sc(510), sc(470)), -148, sc(268), sc(150))
    d.polygon(l_leaf, fill=LEAF_LEFT)

    # 잎맥 + 하이라이트
    r_ang = math.radians(-34)
    r_base = (sc(512), sc(566))
    vein_r = [(r_base[0] + math.cos(r_ang) * sc(300) * t, r_base[1] + math.sin(r_ang) * sc(300) * t) for t in (0.04, 0.78)]
    draw_polyline(d, vein_r, int(sc(13)), VEIN)

    l_ang = math.radians(-148)
    l_base = (sc(510), sc(470))
    vein_l = [(l_base[0] + math.cos(l_ang) * sc(268) * t, l_base[1] + math.sin(l_ang) * sc(268) * t) for t in (0.04, 0.78)]
    draw_polyline(d, vein_l, int(sc(12)), VEIN)

    # 잎 위쪽 하이라이트 (은은한 밝은 초록 선)
    for base, ang_deg, length, off in ((r_base, -34, sc(300), -sc(22)), (l_base, -148, sc(268), -sc(20))):
        a = math.radians(ang_deg)
        ax, ay = math.cos(a), math.sin(a)
        nx, ny = -math.sin(a), math.cos(a)
        hl = [
            (base[0] + ax * length * t + nx * off, base[1] + ay * length * t + ny * off)
            for t in (0.18, 0.52)
        ]
        draw_polyline(d, hl, int(sc(11)), HILITE)

    # 줄기 아래쪽 살짝 밝은 면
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


def rounded_mask(S, radius_ratio=0.225, circle=False):
    """4x 슈퍼샘플 마스크 → 안티앨리어스."""
    ss = 4
    big = Image.new("L", (S * ss, S * ss), 0)
    d = ImageDraw.Draw(big)
    if circle:
        d.ellipse([0, 0, S * ss - 1, S * ss - 1], fill=255)
    else:
        r = int(S * ss * radius_ratio)
        d.rounded_rectangle([0, 0, S * ss - 1, S * ss - 1], radius=r, fill=255)
    return big.resize((S, S), Image.LANCZOS)


def sprout_on(size, scale, circle=False):
    """size px 아이콘 하나 렌더: 크림 배경(둥근 사각/원) + 중앙 새싹."""
    ss = 4
    S = size * ss
    sprout = make_sprout_master(S)
    bbox = sprout.getbbox()
    sprout = sprout.crop(bbox)
    sw, sh = sprout.size
    target = S * scale
    ratio = target / max(sw, sh)
    sprout = sprout.resize((max(1, int(sw * ratio)), max(1, int(sh * ratio))), Image.LANCZOS)

    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bg = gradient_bg(S, CREAM_TOP, CREAM_BOTTOM).convert("RGBA")
    # 배경 원/둥근사각 안쪽에 아주 은은한 테두리 (아이콘 외곽선이 밝은 배경에서도 보이도록)
    mask = rounded_mask(S, 0.225, circle=circle)
    canvas.paste(bg, (0, 0), mask)

    # 외곽선: 크림보다 살짝 진한 웜톤 1.5% 두께
    edge = ImageDraw.Draw(canvas)
    outline_w = max(2, int(S * 0.012))
    if circle:
        edge.ellipse([outline_w // 2, outline_w // 2, S - 1 - outline_w // 2, S - 1 - outline_w // 2],
                     outline=(232, 205, 168, 255), width=outline_w)
    else:
        r = int(S * 0.225)
        edge.rounded_rectangle([outline_w // 2, outline_w // 2, S - 1 - outline_w // 2, S - 1 - outline_w // 2],
                               radius=r, outline=(232, 205, 168, 255), width=outline_w)

    x = (S - sprout.width) // 2
    y = (S - sprout.height) // 2 + int(S * 0.01)
    canvas.alpha_composite(sprout, (x, y))

    # 마스크 밖으로 삐져나온 외곽선 정리
    final = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    final.paste(canvas, (0, 0), mask)
    return final.resize((size, size), Image.LANCZOS)


def adaptive_foreground(size):
    """108dp 적응형 전경: 투명 배경 + 안전영역(가운데 66dp) 안에 들어오는 새싹."""
    ss = 4
    S = size * ss
    sprout = make_sprout_master(S)
    bbox = sprout.getbbox()
    sprout = sprout.crop(bbox)
    sw, sh = sprout.size
    target = S * 0.52   # 108dp 중 약 56dp (적응형 마스크 안전영역 66dp 안에 들어오게)
    ratio = target / max(sw, sh)
    sprout = sprout.resize((max(1, int(sw * ratio)), max(1, int(sh * ratio))), Image.LANCZOS)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(sprout, ((S - sprout.width) // 2, (S - sprout.height) // 2))
    return canvas.resize((size, size), Image.LANCZOS)


def main():
    densities = {
        "mdpi": 1.0,
        "hdpi": 1.5,
        "xhdpi": 2.0,
        "xxhdpi": 3.0,
        "xxxhdpi": 4.0,
    }
    for name, mul in densities.items():
        folder = os.path.join(RES, "mipmap-" + name)
        os.makedirs(folder, exist_ok=True)
        legacy_px = int(48 * mul)
        sprout_on(legacy_px, 0.66, circle=False).save(os.path.join(folder, "ic_launcher.png"), optimize=True)
        sprout_on(legacy_px, 0.66, circle=True).save(os.path.join(folder, "ic_launcher_round.png"), optimize=True)
        adaptive_foreground(int(108 * mul)).save(os.path.join(folder, "ic_launcher_foreground.png"), optimize=True)
        print(name, legacy_px, int(108 * mul))

    # 미리보기용 (저장소 밖에서만 사용)
    prev_dir = os.environ.get("ICON_PREVIEW_DIR")
    if prev_dir:
        os.makedirs(prev_dir, exist_ok=True)
        sprout_on(512, 0.66, circle=False).save(os.path.join(prev_dir, "preview_legacy_512.png"))
        sprout_on(512, 0.66, circle=True).save(os.path.join(prev_dir, "preview_round_512.png"))
        adaptive_foreground(432).save(os.path.join(prev_dir, "preview_foreground_432.png"))
        make_sprout_master(512).save(os.path.join(prev_dir, "preview_sprout_512.png"))
        print("preview ->", prev_dir)


if __name__ == "__main__":
    main()
