#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""오늘 뭐하고 놀지? — PWA 아이콘: 순백 배경 + 빼꼼 내미는 2D 검은 토끼 (PIL 전용).

원본: downloads/icon-bunny-style-peek.png (1024×1024, 순백 배경 위에서 오른쪽 아래
      구석에서 얼굴을 빼꼼 내미는 2D 검은 토끼 — 귀 끝·몸통은 원본 가장자리에서 잘려 있음)

  assets/icons/icon-180.png           180×180  apple-touch-icon
  assets/icons/icon-192.png           192×192  manifest any / 헤더·푸터 로고
  assets/icons/icon-512.png           512×512  manifest any
  assets/icons/icon-512-maskable.png  512×512  manifest maskable
                                      (원본을 84% 크기(430px)로 줄여 순백 #FFFFFF 캔버스
                                       중앙에 배치 — 원형·One UI 스쿼클 런처 마스크의 안전
                                       영역(원 지름 80% = 410px) 안에 웃는 얼굴·두 눈·
                                       입이 모두 들어와 잘리지 않는다)
  assets/icons/favicon-32.png          32×32   브라우저 탭 파비콘

any 아이콘 4종은 원본 1024×1024를 통째로(토끼가 가장자리까지 꽉 찬 full-bleed) LANCZOS로
줄인다. 원본 테두리에서 이어진 살짝 회색인 배경(250~254)은 플러드 필로 순백 #FFFFFF로
정리해 흰 타일 위에서도 이음매가 없다.

실행:  python3 scripts/make_bunny_icons.py [원본경로]
"""
import os
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "icons")
DEFAULT_SRC = "/workspace/downloads/icon-bunny-style-peek.png"

# maskable: 512 캔버스에서 원본을 84% 크기(430px)로 중앙 배치 (요청 범위 80~84%)
MASKABLE_SCALE = 0.84
WHITE = (255, 255, 255)


def clean_background(img, thresh=235):
    """테두리에서 이어진 밝은 배경(순백이 아닌 250~254 회색 포함)만 정확한 #FFFFFF로 통일."""
    a = np.asarray(img.convert("RGB")).copy()
    light = a.min(axis=2) >= thresh
    h, w = light.shape
    visited = np.zeros((h, w), dtype=bool)
    dq = deque()

    def seed(y, x):
        if light[y, x] and not visited[y, x]:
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

    a[visited] = WHITE
    return Image.fromarray(a, "RGB"), int(visited.sum())


def make_maskable(src):
    side = int(round(512 * MASKABLE_SCALE))
    scaled = src.resize((side, side), Image.LANCZOS)
    canvas = Image.new("RGB", (512, 512), WHITE)
    off = (512 - side) // 2
    canvas.paste(scaled, (off, off))
    return canvas, dict(scale=MASKABLE_SCALE, side=side, offset=off)


def content_stats(canvas):
    """토끼(흰색이 아닌) 픽셀의 경계와 중심 기준 최대 반지름."""
    a = np.asarray(canvas).astype(int)
    bunny = a.min(axis=2) < 235
    ys, xs = np.where(bunny)
    c = (canvas.width - 1) / 2.0
    r = np.sqrt((xs - c) ** 2 + (ys - c) ** 2)
    i = int(r.argmax())
    # 안전 원(반지름 204.8) 밖으로 나가는 토끼 픽셀 수
    outside_safe = int((r > 204.8).sum())
    return dict(x0=int(xs.min()), y0=int(ys.min()), x1=int(xs.max()), y1=int(ys.max()),
                max_r=float(r[i]), max_r_at=(int(xs[i]), int(ys[i])),
                outside_safe=outside_safe, bunny_px=int(bunny.sum()))


def main():
    src_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC
    raw = Image.open(src_path).convert("RGB")
    src, cleaned = clean_background(raw)
    print("source:", src_path, raw.size, "→", src.size, "background whitened px:", cleaned)
    os.makedirs(OUT, exist_ok=True)

    # any 아이콘: 원본 정사각 전체를 LANCZOS로 축소 (토끼가 가장자리까지 꽉 참)
    for name, px in [("icon-512.png", 512), ("icon-192.png", 192),
                     ("icon-180.png", 180), ("favicon-32.png", 32)]:
        img = src.resize((px, px), Image.LANCZOS)
        path = os.path.join(OUT, name)
        img.save(path, optimize=True)
        print("saved", path, img.size, "corners:",
              img.getpixel((0, 0)), img.getpixel((px - 1, 0)),
              img.getpixel((0, px - 1)), img.getpixel((px - 1, px - 1)))

    # maskable: 84% 중앙 배치 + 순백 캔버스
    canvas, info = make_maskable(src)
    path = os.path.join(OUT, "icon-512-maskable.png")
    canvas.save(path, optimize=True)
    print("saved", path, canvas.size, info)

    st = content_stats(canvas)
    print("maskable bunny bbox:", (st["x0"], st["y0"], st["x1"], st["y1"]),
          "max r %.1f at %s — circle 256.0, safe 204.8, outside-safe px %d / %d"
          % (st["max_r"], st["max_r_at"], st["outside_safe"], st["bunny_px"]))
    # 캔버스 가장자리 12px 프레임이 모두 순백인지
    a = np.asarray(canvas)
    frame = np.concatenate([a[:12, :].reshape(-1, 3), a[-12:, :].reshape(-1, 3),
                            a[:, :12].reshape(-1, 3), a[:, -12:].reshape(-1, 3)])
    print("maskable outer frame pure white:", bool((frame == 255).all()))


if __name__ == "__main__":
    main()
