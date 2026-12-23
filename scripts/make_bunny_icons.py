#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""오늘 뭐하고 놀지? — PWA 아이콘: 순백 배경(#FFFFFF) 2D 검은 토끼 클로즈업 (PIL 전용).

원본: downloads/icon-bunny-2d-closeup-white.png (1024×1024, 컵 없이 웃는 2D 검은 토끼 —
      귀 끝부터 패딩 깃까지 꽉 찬 클로즈업, 배경 순백 #FFFFFF)

  assets/icons/icon-180.png           180×180  apple-touch-icon
  assets/icons/icon-192.png           192×192  manifest any / 헤더·푸터 로고
  assets/icons/icon-512.png           512×512  manifest any
  assets/icons/icon-512-maskable.png  512×512  manifest maskable
                                      (Samsung One UI 스쿼클·안드로이드 원형 마스크가
                                       귀 끝을 자르지 않도록 위 10%·좌우 12% 흰 여백,
                                       몸통은 아래 가장자리까지 이어지게 배치)
  assets/icons/favicon-32.png          32×32   브라우저 탭 파비콘

any 아이콘은 원본에서 위 24px·옆 60px를 기준으로 900×900 정사각으로 잘라(아래 몸통
100px 덜어냄 → 얼굴·귀가 더 크고 또렷) LANCZOS로 축소한다. 잘린 아래 몸통은 아이콘
아래 가장자리에서 자연스럽게 이어진다.

배경은 테두리에서 연결된 거의 흰 픽셀(>=250, 채도 낮음)만 #FFFFFF로 정리한다.

실행:  python3 scripts/make_bunny_icons.py [원본경로]
"""
import os
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "icons")
DEFAULT_SRC = "/workspace/downloads/icon-bunny-2d-closeup-white.png"

WHITE = (255, 255, 255)

# any 아이콘 크롭: 900×900 정사각 (x 60..960, y 24..924)
ANY_CROP_X = 60
ANY_CROP_Y = 24
ANY_CROP_SIDE = 900

# maskable: 위 흰 여백 52px(10.2%), 좌우 (512-내용폭)/2 ≈ 60px(11.8%), 아래는 몸통이 가장자리까지
MASKABLE_TOP_PAD = 52
MASKABLE_CONTENT_DARK = 240  # 내용(토끼) 판정: 채널 최솟값 < 240


def whiten_background(img):
    """테두리에서 이어진 거의 흰 배경만 정확한 #FFFFFF로 만든다."""
    a = np.asarray(img.convert("RGB")).astype(np.uint8).copy()
    mn = a.min(axis=2)
    mx = a.max(axis=2)
    near_white = (mn >= 250) & ((mx - mn) <= 6)
    h, w = near_white.shape
    visited = np.zeros((h, w), dtype=bool)
    dq = deque()

    def seed(y, x):
        if near_white[y, x] and not visited[y, x]:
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

    a[visited] = 255
    return Image.fromarray(a, "RGB"), float(visited.mean())


def content_bbox(img):
    """토끼(어두운/유색) 픽셀의 경계 상자 (x0, y0, x1, y1) — x1/y1 포함."""
    a = np.asarray(img.convert("RGB"))
    dark = a.min(axis=2) < MASKABLE_CONTENT_DARK
    ys, xs = np.where(dark)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def make_maskable(master):
    """512×512 maskable: 위 52px·좌우 ~60px 흰 여백, 몸통은 아래 가장자리까지."""
    x0, y0, x1, y1 = content_bbox(master)
    cw, ch = x1 - x0 + 1, y1 - y0 + 1
    scale = (512 - MASKABLE_TOP_PAD) / float(ch)  # 내용 높이를 460px에 맞춤
    new_w = int(round(cw * scale))
    new_h = 512 - MASKABLE_TOP_PAD
    crop = master.crop((x0, y0, x1 + 1, y1 + 1)).resize((new_w, new_h), Image.LANCZOS)

    canvas = Image.new("RGB", (512, 512), WHITE)
    off_x = (512 - new_w) // 2
    canvas.paste(crop, (off_x, MASKABLE_TOP_PAD))

    # 내용 아래(몸통 잘린 면)는 없음 — 아래 가장자리까지 내용이 닿아 있음.
    # 위·좌우는 순백 여백 유지.
    return canvas, dict(off_x=off_x, top=MASKABLE_TOP_PAD, new_w=new_w, new_h=new_h,
                        scale=round(scale, 4), src_bbox=(x0, y0, x1, y1))


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC
    master, whitened = whiten_background(Image.open(src))
    print("source:", src, master.size, "whitened bg %.1f%%" % (whitened * 100))
    print("content bbox (x0,y0,x1,y1):", content_bbox(master))

    os.makedirs(OUT, exist_ok=True)

    # any 아이콘: 900×900 크롭 → LANCZOS 축소
    side = ANY_CROP_SIDE
    crop = master.crop((ANY_CROP_X, ANY_CROP_Y, ANY_CROP_X + side, ANY_CROP_Y + side))
    for name, px in [("icon-512.png", 512), ("icon-192.png", 192),
                     ("icon-180.png", 180), ("favicon-32.png", 32)]:
        img = crop.resize((px, px), Image.LANCZOS)
        path = os.path.join(OUT, name)
        img.save(path, optimize=True)
        print("saved", path, img.size)

    # maskable
    canvas, info = make_maskable(master)
    path = os.path.join(OUT, "icon-512-maskable.png")
    canvas.save(path, optimize=True)
    print("saved", path, canvas.size, info)

    # maskable 안전 점검: 토끼 픽셀의 중심(255.5,255.5) 기준 최대 반지름
    a = np.asarray(canvas).astype(int)
    dark = a.min(axis=2) < MASKABLE_CONTENT_DARK
    ys, xs = np.where(dark)
    r = np.sqrt((xs - 255.5) ** 2 + (ys - 255.5) ** 2)
    i = int(r.argmax())
    print("maskable: max r %.1f at (%d,%d) — circle 256, safe 204.8" % (r[i], xs[i], ys[i]))
    # 귀(위쪽 45% 높이 = y < 0.45*512)만 따로
    up = ys < 255.5
    print("maskable: upper-half (ears/head) max r %.1f at (%d,%d)"
          % (r[up].max(), xs[up][int(r[up].argmax())], ys[up][int(r[up].argmax())]))


if __name__ == "__main__":
    main()
