"""Paint the skill icons. uv run --no-project --with numpy,pillow python -I tools/hud_icons.py <out dir>"""
import sys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
OUT = sys.argv[1]; S = 128; K = 4
def fbm(n, seed, octaves=6, stretch=1.0):
    r = np.random.default_rng(seed); out = np.zeros((n, n))
    for o in range(octaves):
        c = 3 * 2 ** o; g = Image.fromarray((r.random((max(2, int(c * stretch)), c)) * 255).astype("u1")).resize((n, n), Image.BICUBIC); out += np.asarray(g, float) / 255 / 2 ** o
    return (out - out.min()) / np.ptp(out)
def ramp(v, stops):
    xs = [s[0] for s in stops]; return np.stack([np.interp(v, xs, [s[1][i] for s in stops]) for i in range(3)], -1)
def save(a, name, size=None):
    im = Image.fromarray(np.clip(a, 0, 255).astype("u1")); im = im.resize(size, Image.LANCZOS) if size else im; im.save(f"{OUT}/{name}.webp", quality=90)
def icon(name, tint, draw, back=(10, 12, 16)):
    n = S * K; base = ramp(fbm(n, sum(map(ord, name))) * .55 + .1, [(0, back), (1, tuple(int(c * .45) for c in tint))]); y, x = np.mgrid[-1:1:n * 1j, -1:1:n * 1j]; base *= (1.1 - .75 * np.hypot(x, y))[..., None].clip(0, 1)
    layer = Image.new("L", (n, n)); solid = Image.new("RGBA", (n, n)); draw(ImageDraw.Draw(layer), ImageDraw.Draw(solid), n)
    acc = base; m = np.asarray(layer, float) / 255
    for radius, gain in ((60, 1.5), (26, 1.0), (9, .8)): acc = acc + (np.asarray(layer.filter(ImageFilter.GaussianBlur(radius)), float) / 255)[..., None] * np.array(tint) * gain
    core = np.asarray(layer.filter(ImageFilter.GaussianBlur(3)), float)[..., None] / 255; acc = acc * (1 - core * .8) + core * (np.array(tint) * .35 + 175)
    so = np.asarray(solid.filter(ImageFilter.GaussianBlur(1.5)), float); acc = acc * (1 - so[..., 3:] / 255) + so[..., :3] * so[..., 3:] / 255
    save(acc, name, (S, S))
def crescent(g, n, cx, cy, r, a0, a1, w):
    p = [(cx + math.cos(a) * (r + w * math.sin(math.pi * t)) , cy + math.sin(a) * (r + w * math.sin(math.pi * t))) for t in np.linspace(0, 1, 40) for a in [a0 + (a1 - a0) * t]]; q = [(cx + math.cos(a) * r, cy + math.sin(a) * r) for t in np.linspace(1, 0, 40) for a in [a0 + (a1 - a0) * t]]; g.polygon([(x * n, y * n) for x, y in p + q], fill=255)
def arrow(g, n, x0, y0, a, ln, w=.012):
    x1, y1 = x0 + math.cos(a) * ln, y0 + math.sin(a) * ln; g.line([(x0 * n, y0 * n), (x1 * n, y1 * n)], fill=255, width=int(w * n)); h = .075
    g.polygon([((x1 + math.cos(a) * h) * n, (y1 + math.sin(a) * h) * n)] + [((x1 + math.cos(a + s * 2.2) * h * .55) * n, (y1 + math.sin(a + s * 2.2) * h * .55) * n) for s in (1, -1)], fill=255)
def blob(g, n, x, y, r, f=255): g.ellipse([(x - r) * n, (y - r) * n, (x + r) * n, (y + r) * n], fill=f)
def fire(g, n, cx, cy, s):
    for dx, h, w in ((0, .5, .17), (-.13, .33, .11), (.14, .36, .11), (-.05, .4, .09)):
        L = [(cx + dx * s + math.sin(t * 5 + dx * 20) * .03 * s * t + side * w * s * math.sin(math.pi * min(1, .25 + .75 * t)) ** 1.2 * (1 - t * .3), cy - h * s * t) for side, ts in ((1, np.linspace(0, 1, 24)), (-1, np.linspace(1, 0, 24))) for t in ts]; g.polygon([(x * n, y * n) for x, y in L], fill=255)
icon("swordsman-attack", (120, 190, 255), lambda g, s, n: (crescent(g, n, .3, .72, .42, -1.75, .15, .09), crescent(g, n, .2, .85, .5, -1.5, -.1, .05)))
icon("swordsman-skill", (255, 90, 40), lambda g, s, n: [crescent(g, n, .5, .5, .25 + .02 * k, k * 2.094, k * 2.094 + 1.9, .11) for k in range(3)] + [blob(g, n, .5, .5, .05)])
icon("archer-attack", (150, 255, 140), lambda g, s, n: (arrow(g, n, .2, .8, -math.pi / 4, .68, .025), crescent(g, n, .22, .78, .42, -1.65, .08, .025)))
icon("archer-skill", (190, 255, 90), lambda g, s, n: [arrow(g, n, .5, .92, -math.pi / 2 + (k - 3) * .24, .6 - abs(k - 3) * .03, .016) for k in range(7)])
icon("musketeer-attack", (255, 190, 80), lambda g, s, n: (g.line([(.1 * n, .5 * n), (.62 * n, .5 * n)], fill=150, width=int(.035 * n)), blob(g, n, .72, .5, .085), [g.line([(.72 * n, .5 * n), ((.72 + math.cos(a) * r) * n, (.5 + math.sin(a) * r) * n)], fill=255, width=int(.016 * n)) for a, r in zip(np.linspace(0, math.tau, 13)[:-1], [.24, .14] * 6)]))
icon("musketeer-skill", (255, 140, 60), lambda g, s, n: [(g.line([(.16 * n, .5 * n), ((.16 + math.cos(a) * .55) * n, (.5 + math.sin(a) * .55) * n)], fill=110, width=int(.014 * n)), blob(g, n, .16 + math.cos(a) * .62, .5 + math.sin(a) * .62, .042)) for a in np.linspace(-.62, .62, 6)] + [blob(g, n, .16, .5, .07)])
def skull(g, s, n, cy=.44):
    blob(g, n, .5, cy, .2); g.rectangle([.4 * n, (cy + .1) * n, .6 * n, (cy + .29) * n], fill=255)
    for x in (.42, .58): blob(s, n, x, cy + .03, .055, (6, 24, 12, 255))
    s.polygon([(.5 * n, (cy + .09) * n), (.475 * n, (cy + .15) * n), (.525 * n, (cy + .15) * n)], fill=(6, 24, 12, 255)); [s.line([(x * n, (cy + .2) * n), (x * n, (cy + .29) * n)], fill=(6, 24, 12, 255), width=int(.012 * n)) for x in (.45, .5, .55)]
icon("shaman-attack", (90, 255, 170), lambda g, s, n: (fire(g, n, .5, .78, 1.15), blob(g, n, .5, .7, .13)))
icon("shaman-skill", (70, 230, 80), lambda g, s, n: (skull(g, s, n), [crescent(g, n, .5, .52, .36 + .03 * k, k * 2.1 + .3, k * 2.1 + 1.6, .04) for k in range(3)]))
def jian(g, n, x, y, a, ln, f=255):
    c, s = math.cos(a), math.sin(a); at = lambda u, v: ((x + c * u * ln - s * v * ln) * n, (y + s * u * ln + c * v * ln) * n)
    g.polygon([at(-.28, -.055), at(.55, -.045), at(.72, 0), at(.55, .045), at(-.28, .055)], fill=f); g.polygon([at(-.3, -.17), at(-.24, 0), at(-.3, .17), at(-.36, 0)], fill=f); g.line([at(-.34, 0), at(-.6, 0)], fill=f, width=int(.05 * ln * n))
icon("immortal-attack", (110, 215, 255), lambda g, s, n: (jian(g, n, .47, .53, -math.pi / 4, .62), crescent(g, n, .3, .72, .5, -1.5, -.1, .02)))
icon("immortal-skill", (120, 190, 255), lambda g, s, n: [jian(g, n, .5 + math.cos(k * math.tau / 8) * .27, .5 + math.sin(k * math.tau / 8) * .27, k * math.tau / 8, .22) for k in range(8)] + [blob(g, n, .5, .5, .045)])
def rider(g, n): jian(g, n, .47, .74, -.12, .6); blob(g, n, .5, .24, .06); g.polygon([(x * n, y * n) for x, y in ((.45, .31), (.56, .31), (.64, .66), (.38, .68))], fill=255); [crescent(g, n, .3 + k * .32, .92, .1, -2.9, -.3, .03) for k in range(2)]
icon("immortal-fly", (170, 235, 255), lambda g, s, n: rider(g, n))
def horned(g, s, n):
    for side in (1, -1): crescent(g, n, .5 + side * .15, .3, .2, *((-.9, 1.7) if side > 0 else (math.pi + .9, math.pi - 1.7)), .07)
    g.polygon([(x * n, y * n) for x, y in ((.36, .42), (.64, .42), (.66, .56), (.59, .82), (.41, .82), (.34, .56))], fill=255); [g.polygon([(( .5 + k * x) * n, y * n) for x, y in ((.15, .47), (.33, .52), (.16, .58))], fill=255) for k in (1, -1)]
    for x in (.42, .58): blob(s, n, x, .55, .022, (40, 16, 8, 255)); blob(s, n, .5 + (x - .5) * .55, .76, .016, (40, 16, 8, 255))
icon("swordsman-ride", (255, 170, 90), horned)
def shape(g, n, points, f=255): g.polygon([(x * n, y * n) for x, y in points], fill=f)
def stag(g, s, n):
    for k in (1, -1):
        for a, b, w in (((.05, .42), (.13, .3), .035), ((.13, .3), (.27, .2), .03), ((.27, .2), (.27, .07), .022), ((.13, .3), (.1, .12), .022), ((.22, .235), (.4, .17), .02)): g.line([((.5 + k * a[0]) * n, a[1] * n), ((.5 + k * b[0]) * n, b[1] * n)], fill=255, width=int(w * n))
        shape(g, n, [(.5 + k * x, y) for x, y in ((.1, .46), (.31, .4), (.13, .55))])
    shape(g, n, ((.39, .42), (.61, .42), (.63, .55), (.555, .84), (.445, .84), (.37, .55)))
    for k in (1, -1): blob(s, n, .5 + k * .075, .55, .02, (40, 24, 8, 255))
    blob(s, n, .5, .81, .03, (40, 24, 8, 255))
icon("archer-ride", (255, 205, 95), stag)
def tusker(g, s, n):
    for k in (1, -1):
        shape(g, n, [(.5 + k * x, y) for x, y in ((.13, .24), (.3, .2), (.42, .34), (.38, .56), (.26, .66), (.15, .52))], 150)
        g.line([((.5 + k * x) * n, y * n) for x, y in ((.12, .56), (.17, .7), (.27, .77))], fill=255, width=int(.035 * n), joint="curve")
    blob(g, n, .42, .28, .12); blob(g, n, .58, .28, .12); shape(g, n, ((.31, .3), (.69, .3), (.66, .54), (.57, .64), (.55, .86), (.62, .9), (.6, .95), (.48, .93), (.44, .64), (.34, .54)))
    for x in (.4, .6): blob(s, n, x, .43, .02, (40, 16, 8, 255))
    [s.line([(.455 * n, y * n), (.55 * n, y * n)], fill=(90, 40, 20, 255), width=int(.01 * n)) for y in (.66, .73, .8)]
icon("musketeer-ride", (255, 150, 95), tusker)
def prowler(g, s, n):
    blob(g, n, .5, .5, .27); blob(g, n, .5, .64, .17); ink = (4, 26, 18, 255)
    for k in (1, -1):
        blob(g, n, .5 + k * .2, .26, .085); at = lambda *p: [((.5 + k * x) * n, y * n) for x, y in p]
        s.polygon(at((.05, .52), (.18, .42), (.17, .52)), fill=ink); s.polygon(at((.27, .5), (.15, .57), (.265, .56)), fill=ink); s.polygon(at((.25, .62), (.14, .64), (.22, .67)), fill=ink); s.polygon(at((.03, .25), (.05, .4), (.09, .27)), fill=ink); s.line(at((0, .66), (.08, .7)), fill=ink, width=int(.014 * n)); g.polygon(at((.05, .74), (.1, .74), (.075, .93)), fill=255)
    s.polygon([(.455 * n, .59 * n), (.545 * n, .59 * n), (.5 * n, .65 * n)], fill=ink)
icon("shaman-ride", (90, 255, 175), prowler)
def yan(g, s, n):
    s.polygon([(.36 * n, .3 * n), (.66 * n, .26 * n), (.7 * n, .86 * n), (.38 * n, .88 * n)], fill=(226, 178, 84, 255)); [s.line([(.41 * n, y * n), (.64 * n, (y - .02) * n)], fill=(150, 24, 16, 255), width=int(.02 * n)) for y in (.62, .69, .76, .83)]; s.ellipse([.44 * n, .38 * n, .6 * n, .54 * n], outline=(150, 24, 16, 255), width=int(.02 * n)); fire(g, n, .52, .62, 1.05)
icon("talisman", (255, 110, 30), yan)
icon("dodge", (170, 220, 255), lambda g, s, n: (crescent(g, n, .5, .5, .27, -2.6, 1.7, .08), g.polygon([(.36 * n, .72 * n), (.56 * n, .66 * n), (.52 * n, .9 * n)], fill=255)))
