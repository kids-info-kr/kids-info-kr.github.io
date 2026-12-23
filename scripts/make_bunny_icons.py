#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""오늘 뭐하고 놀지? — PWA 아이콘: 순백 배경(#FFFFFF) 3D 검은 토끼 (PIL 전용).

원본: downloads/icon-bunny-cup-3d-white.png (1024×1024, 토끼가 컵을 들고 나무 책상에 기대어 있는 3D 클레이 그림)

  assets/icons/icon-180.png           180×180  apple-touch-icon
  assets/icons/icon-192.png           192×192  manifest any / 헤더 로고
  assets/icons/icon-512.png           512×512  manifest any
  assets/icons/icon-512-maskable.png  512×512  manifest maskable
                                      (안드로이드 원형·스쿼클 마스크가 귀·앞발을 자르지 않도록
                                       안전원(지름 80%) 안에 토끼가 다 들어오게 ~14% 여백)
  assets/icons/favicon-32.png          32×32   브라우저 탭 파비콘

배경은 테두리에서 연결된 거의 흰 픽셀(>=242, 채도 낮음)만 #FFFFFF로 정리해
원본의 미세한 회색 노이즈 없이 순백으로 맞춘다. 나무 책상·토끼·그림자는 그대로 둔다.

실행:  python3 scripts/make_bunny_icons.py [원본경로]
"""
import os
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "icons")
DEFAULT_SRC = "/workspace/downloads/icon-bunny-cup-3d-white.png"

WHITE = (255, 255, 255)
MASKABLE_CONTENT = 372  # 512 캔버스 안에 넣을 그림 크기 (여백 70px = 13.7%)


def whiten_background(img):
    """테두리에서 이어진 거의 흰 배경만 정확한 #FFFFFF로 만든다."""
    a = np.asarray(img.convert("RGB")).astype(np.uint8).copy()
    mn = a.min(axis=2)
    mx = a.max(axis=2)
    near_white = (mn >= 242) & ((mx - mn) <= 8)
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


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC
    master, whitened = whiten_background(Image.open(src))
    print("source:", src, master.size, "whitened bg %.1f%%" % (whitened * 100))

    os.makedirs(OUT, exist_ok=True)

    # any 아이콘: 원본 정사각 구도를 그대로 LANCZOS 축소
    for name, px in [("icon-512.png", 512), ("icon-192.png", 192),
                     ("icon-180.png", 180), ("favicon-32.png", 32)]:
        img = master.resize((px, px), Image.LANCZOS)
        path = os.path.join(OUT, name)
        img.save(path, optimize=True)
        print("saved", path, img.size)

    # maskable: 순백 512 캔버스 가운데에 그림을 372px로 넣어 안전원 안에 토끼가 들어오게.
    # 아래쪽 나무 책상은 그림 밖으로 이어 붙여(가장자리 픽셀 확장) 원형·스쿼클 마스크에서
    # 책상 띠가 허공에 뜬 채 잘리지 않고 화면 아래까지 자연스럽게 채워지게 한다.
    canvas = Image.new("RGB", (512, 512), WHITE)
    content = master.resize((MASKABLE_CONTENT, MASKABLE_CONTENT), Image.LANCZOS)
    off = (512 - MASKABLE_CONTENT) // 2
    canvas.paste(content, (off, off))

    px = content.load()

    def is_bg(c):
        return min(c) >= 242 and (max(c) - min(c)) <= 8

    # 내용물 아래쪽에서부터 올라가며 좌우 가장자리가 흰 배경이 아닌 마지막 행 = 나무 책상 상단
    # (책상은 오른쪽이 살짝 높은 원근 구도라 좌우 가장자리를 함께 본다)
    desk_row = MASKABLE_CONTENT - 1
    for y in range(MASKABLE_CONTENT - 1, -1, -1):
        if is_bg(px[0, y]) and is_bg(px[MASKABLE_CONTENT - 1, y]):
            desk_row = min(MASKABLE_CONTENT - 1, y + 1)
            break

    cpx = canvas.load()
    for y in range(off + desk_row, 512):
        sy = min(y - off, MASKABLE_CONTENT - 1)
        for x in range(512):
            sx = x - off
            if sx < 0:
                sx = 0
            elif sx >= MASKABLE_CONTENT:
                sx = MASKABLE_CONTENT - 1
            cpx[x, y] = px[sx, sy]

    path = os.path.join(OUT, "icon-512-maskable.png")
    canvas.save(path, optimize=True)
    print("saved", path, canvas.size, "padding", off, "px", "desk row", off + desk_row)


if __name__ == "__main__":
    main()
