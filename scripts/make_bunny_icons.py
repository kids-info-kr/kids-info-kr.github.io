#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""오늘 뭐하고 놀지? — PWA 아이콘: 노란 링 + 정면 2D 웃는 검은 토끼 (PIL 전용).

원본: downloads/icon-bunny-yellow-front.png (1024×1024, 정면을 보고 웃는 2D 검은 토끼,
      흰 원 안에 토끼 얼굴·귀가 있고 바깥은 노란 테두리)

  assets/icons/icon-180.png           180×180  apple-touch-icon
  assets/icons/icon-192.png           192×192  manifest any / 헤더·푸터 로고
  assets/icons/icon-512.png           512×512  manifest any
  assets/icons/icon-512-maskable.png  512×512  manifest maskable
                                      (원본을 84%로 줄여 중앙에 놓고 바깥을 원본 테두리에서
                                       뽑은 정확한 노란색으로 채워 — 원형·One UI 스쿼클
                                       런처 마스크에서 균일한 노란 링이 보이고 토끼 귀가
                                       잘리지 않는다)
  assets/icons/favicon-32.png          32×32   브라우저 탭 파비콘

any 아이콘 4종은 원본 1024×1024를 통째로(노란 테두리까지 꽉 찬 정사각) LANCZOS로 줄인다.
maskable은 512×512 노란 캔버스 중앙에 원본을 84% 크기(430px)로 붙이고, 캔버스 가장자리와
이어진 노란 픽셀을 뽑아 둔 노란색(#FFD23B)으로 통일해 링이 매끈하게 이어진다.

실행:  python3 scripts/make_bunny_icons.py [원본경로]
"""
import os
import sys
from collections import Counter, deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "icons")
DEFAULT_SRC = "/workspace/downloads/icon-bunny-yellow-front.png"

# maskable: 원본을 512 캔버스에서 84% 크기(430px)로 중앙 배치 (요청 범위 82~86%)
MASKABLE_SCALE = 0.84
# 노란 테두리 판정(플러드 필): 밝은 노란 계열
def is_yellowish(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (r > 225) & (g > 170) & (b < 140)


def sample_yellow(img):
    """원본 바깥 테두리(가장자리 16px 프레임)에서 가장 많은 노란색 RGB를 뽑는다."""
    a = np.asarray(img.convert("RGB"))
    frame = np.concatenate([
        a[:16, :].reshape(-1, 3), a[-16:, :].reshape(-1, 3),
        a[:, :16].reshape(-1, 3), a[:, -16:].reshape(-1, 3),
    ])
    frame = frame[is_yellowish(frame)]
    color = Counter(map(tuple, frame)).most_common(1)[0][0]
    return tuple(int(v) for v in color)


def unify_yellow(img, yellow):
    """가장자리에서 이어진 노란 계열 픽셀만 정확한 yellow로 통일한다(링 매끈)."""
    a = np.asarray(img.convert("RGB")).copy()
    mask = is_yellowish(a)
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    dq = deque()

    def seed(y, x):
        if mask[y, x] and not visited[y, x]:
            visited[y, x] = True
            dq.append((y, x))

    for x in range(w):
        seed(0, x)
        seed(h - 1, x)
    for y in range(h):
        seed(y, 0)
        seed(y, w - 1)

    while dq:
        y, x = dq.popleft()
        if y > 0:
            seed(y - 1, x)
        if y + 1 < h:
            seed(y + 1, x)
        if x > 0:
            seed(y, x - 1)
        if x + 1 < w:
            seed(y, x + 1)

    a[visited] = yellow
    return Image.fromarray(a, "RGB"), visited


def bunny_stats(canvas, yellow):
    """토끼(노란색·흰색이 아닌) 픽셀의 중심 기준 최대 반지름과 경계."""
    a = np.asarray(canvas).astype(int)
    is_y = is_yellowish(a)
    is_w = a.min(axis=2) >= 235
    bunny = (~is_y) & (~is_w)
    ys, xs = np.where(bunny)
    c = (canvas.width - 1) / 2.0
    r = np.sqrt((xs - c) ** 2 + (ys - c) ** 2)
    i = int(r.argmax())
    return dict(x0=int(xs.min()), y0=int(ys.min()), x1=int(xs.max()), y1=int(ys.max()),
                max_r=float(r[i]), max_r_at=(int(xs[i]), int(ys[i])))


def make_maskable(src, yellow):
    side = int(round(512 * MASKABLE_SCALE))
    scaled = src.resize((side, side), Image.LANCZOS)
    canvas = Image.new("RGB", (512, 512), yellow)
    off = (512 - side) // 2
    canvas.paste(scaled, (off, off))
    canvas, _ = unify_yellow(canvas, yellow)
    return canvas, dict(scale=MASKABLE_SCALE, side=side, offset=off)


def main():
    src_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC
    src = Image.open(src_path).convert("RGB")
    yellow = sample_yellow(src)
    print("source:", src_path, src.size, "sampled yellow:", yellow, "#%02X%02X%02X" % yellow)
    os.makedirs(OUT, exist_ok=True)

    # any 아이콘: 원본 정사각 전체를 LANCZOS로 축소 (노란 테두리까지 꽉 참)
    for name, px in [("icon-512.png", 512), ("icon-192.png", 192),
                     ("icon-180.png", 180), ("favicon-32.png", 32)]:
        img = src.resize((px, px), Image.LANCZOS)
        path = os.path.join(OUT, name)
        img.save(path, optimize=True)
        print("saved", path, img.size, "corners:", img.getpixel((0, 0)), img.getpixel((px - 1, px - 1)))

    # maskable: 84% 중앙 배치 + 노란 링 통일
    canvas, info = make_maskable(src, yellow)
    path = os.path.join(OUT, "icon-512-maskable.png")
    canvas.save(path, optimize=True)
    print("saved", path, canvas.size, info)

    st = bunny_stats(canvas, yellow)
    print("maskable bunny bbox:", (st["x0"], st["y0"], st["x1"], st["y1"]),
          "max r %.1f at %s — circle 256.0, safe 204.8" % (st["max_r"], st["max_r_at"]))
    # 링 균일성: 캔버스 가장자리 12px 프레임이 모두 정확한 노란색인지
    a = np.asarray(canvas)
    frame = np.concatenate([a[:12, :].reshape(-1, 3), a[-12:, :].reshape(-1, 3),
                            a[:, :12].reshape(-1, 3), a[:, -12:].reshape(-1, 3)])
    print("maskable outer frame uniform yellow:", bool((frame == np.array(yellow)).all()),
          "unique:", np.unique(frame, axis=0).tolist()[:4])


if __name__ == "__main__":
    main()
