# Makes the browser tab icons and the in-app logo's mark from the original Slice logo: the orange
# slice alone, uncoloured and unredrawn. Pixels that are not the logo's orange are made transparent, the slice is centred
# on a square, and that square is scaled down.
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
logo = Image.open(src).convert("RGBA")
mark = Image.new("RGBA", logo.size, (0, 0, 0, 0))
lp, mp = logo.load(), mark.load()
for y in range(logo.height):
    for x in range(logo.width):
        r, g, b, a = lp[x, y]
        if a and r > 200 and 90 < g < 200 and b < 150:
            mp[x, y] = (r, g, b, a)
box = mark.getbbox()
slice_ = mark.crop(box)
side = max(slice_.size)

def square(size, pad, background=None):
    """The slice centred on a square of `size`, with `pad` (a share of the side) around it."""
    inner = round(size * (1 - 2 * pad))
    scale = inner / side
    w, h = round(slice_.width * scale), round(slice_.height * scale)
    small = slice_.resize((w, h), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), background or (0, 0, 0, 0))
    canvas.alpha_composite(small, ((size - w) // 2, (size - h) // 2))
    return canvas

print("slice box", box, slice_.size)
# The slice on its own, cropped to its edges, for the in-app logo beside the words "Slice OS".
mark_height = 192
slice_.resize(
    (round(slice_.width * mark_height / slice_.height), mark_height), Image.LANCZOS
).save(f"{out}/slice-mark.png", optimize=True)
# The rightmost orange pixel of each row of that picture, which scripts/make-logo-words.mjs reads
# to set the words "Slice OS" close to the slice's edge.
import json

mark_small = Image.open(f"{out}/slice-mark.png").convert("RGBA")
sp = mark_small.load()
profile = []
for y in range(mark_small.height):
    opaque = [x for x in range(mark_small.width) if sp[x, y][3] > 128]
    profile.append(max(opaque) if opaque else -1)
with open(f"{out}/slice-mark-edge.json", "w") as handle:
    json.dump(profile, handle)
square(32, 0.03).save(f"{out}/tab-icon-32.png", optimize=True)
square(192, 0.03).save(f"{out}/tab-icon-192.png", optimize=True)
# A phone's home screen fills a clear background with black, so this one sits on white.
square(180, 0.14, (255, 255, 255, 255)).convert("RGB").save(f"{out}/tab-icon-apple.png", optimize=True)
big = square(256, 0.03)
big.save(f"{out}/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
