"""Keeps only the largest connected region (the person) of each BodyM silhouette; stray blobs at the image border
would otherwise make the body look cut off. Reports how much area was removed."""
import os, glob, sys, collections
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(HERE, 'data', 'bodym', 'img'); DST = os.path.join(HERE, 'data', 'bodym', 'clean'); os.makedirs(DST, exist_ok=True)
removed = []
for f in sorted(glob.glob(os.path.join(SRC, '*.png'))):
    a = np.asarray(Image.open(f).convert('L')) > 127
    small = a[::2, ::2]; H, W = small.shape; lab = np.zeros(small.shape, np.int32); n = 0; sizes = {}
    for y0, x0 in zip(*np.nonzero(small)):
        if lab[y0, x0]: continue
        n += 1; q = collections.deque([(y0, x0)]); lab[y0, x0] = n; c = 0
        while q:
            y, x = q.popleft(); c += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < H and 0 <= xx < W and small[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; q.append((yy, xx))
        sizes[n] = c
    if not sizes: continue
    big = max(sizes, key=sizes.get); keep = np.repeat(np.repeat(lab == big, 2, 0), 2, 1)[:a.shape[0], :a.shape[1]] & a
    removed.append(1 - keep.sum() / max(1, a.sum()))
    Image.fromarray((keep * 255).astype(np.uint8)).save(os.path.join(DST, os.path.basename(f)))
r = np.array(removed); print(len(r), 'masks; removed area: median %.3f%%, >1%% in %d masks' % (np.median(r) * 100, (r > 0.01).sum()))
