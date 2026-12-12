"""Organic topo after the Higgsfield contour-o: nested hand-drawn contours that pinch on one side."""
import math, pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent
ACCENT, SLATE, NIGHT, LINE, PALE = '#FF7A1F', '#4A4E50', '#121416', '#D8D9D4', '#A9B2C5'
PINCH = math.radians(-25)  # steep side, upper right: contours bunch up like a cliff

def bump(th, k, a, p): return a * math.sin(k * th + p)
SHAPE = [(2, .025, .4), (3, .03, 1.9), (4, .018, 3.1), (5, .014, .7), (7, .008, 2.0)]          # shared hill outline
EXTRA = [(3, .5, 2.5), (5, .35, 1.1), (6, .25, 4.2), (7, .2, 0.3)]             # per-ring drift, grows outward

def r_at(i, n, th, r_in, gap):
    pinch = math.exp(-((math.atan2(math.sin(th - PINCH), math.cos(th - PINCH))) / 0.55) ** 2)
    g = gap * (1 - 0.32 * pinch)
    base = (r_in + i * g) * (1 + sum(bump(th, *w) for w in SHAPE))
    wob = (i / max(n - 1, 1)) * g * 0.3 * (1 - pinch) * sum(bump(th, k, a, p + i * .6) for k, a, p in EXTRA)
    return base + wob

CX = CY = 32
def path(i, n, r_in, gap, cx=None, cy=None, steps=180):
    cx = CX if cx is None else cx; cy = CY if cy is None else cy
    pts = []
    for s in range(steps):
        th = 2 * math.pi * s / steps; r = r_at(i, n, th, r_in, gap)
        pts.append((cx + r * math.cos(th), cy + r * math.sin(th)))
    d = f'M{pts[0][0]:.2f} {pts[0][1]:.2f}'
    for k in range(steps):  # Catmull-Rom to cubic: smooth, no facets
        p0, p1, p2, p3 = (pts[(k + j) % steps] for j in (-1, 0, 1, 2))
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f' C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {p2[0]:.2f} {p2[1]:.2f}'
    return d + 'Z'

def mark(ground, line, dot2, n=5, r_in=11, gap=2.85, w=1.25, dot_r=2.7, dots=((4, -25, 'a'), (4, 140, 'b'), (2, 245, 'b'))):
    global CX, CY
    xs, ys = [], []
    for k in range(360):
        th = math.radians(k); r = r_at(n - 1, n, th, r_in, gap); xs.append(r*math.cos(th)); ys.append(r*math.sin(th))
    CX, CY = 32 - (max(xs) + min(xs)) / 2, 32 - (max(ys) + min(ys)) / 2
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="{ground}"/>',
         f'<g fill="none" stroke="{line}" stroke-width="{w}" stroke-linecap="round">']
    s += [f'<path d="{path(i, n, r_in, gap)}"/>' for i in range(n)] + ['</g>']
    for i, deg, c in dots:
        th = math.radians(deg); r = r_at(i, n, th, r_in, gap)
        s.append(f'<circle cx="{CX + r*math.cos(th):.2f}" cy="{CY + r*math.sin(th):.2f}" r="{dot_r}" fill="{ACCENT if c == "a" else dot2}"/>')
    return ''.join(s) + '</svg>'

if __name__ == '__main__':  # writes the three vector files in this set; PNGs were rendered from them in a browser
    (OUT / 'overcastly-icon.svg').write_text(mark(SLATE, LINE, LINE, n=5, r_in=11, gap=2.85, w=1.25, dot_r=2.7))
    (OUT / 'overcastly-favicon.svg').write_text(mark(SLATE, LINE, LINE, n=3, r_in=10, gap=6.5, w=3.4, dot_r=5.2,
                                                     dots=((2, -25, 'a'), (2, 140, 'b'), (0, 245, 'b'))))
    (OUT / 'overcastly-favicon-16.svg').write_text(mark(SLATE, LINE, LINE, n=2, r_in=11, gap=10, w=5.5, dot_r=8, dots=((1, -25, 'a'),)))
