"""Proposed redesign tokens: the one source for docs/design/mockups/tokens.css and the
contrast tables in redesign-spec.md. Values move into packages/design/src/theme.ts when the
redesign is built (theme.ts stays the source of truth in code). Run: python3 docs/design/tokens.py
"""
import os, sys

# theme.ts name -> (shadcn CSS variable, dark "field", light "daylight", job)
TOKENS = [
    ("canvas",        "--background",           "#0A0C0B", "#F6F7F5", "Page; tab bar; sidebar"),
    ("text",          "--foreground",           "#ECEEEC", "#0E1412", "Words, readouts, icons"),
    ("plate",         "--card / --popover",     "#121614", "#FFFFFF", "Cards, popovers, sheets, HUD (at 92%)"),
    ("raised",        "--muted / --secondary",  "#1A1F1C", "#EFF1EE", "Secondary button, table head, selected row"),
    ("pressed",       "--accent",               "#232925", "#E6E9E5", "Hover and pressed fill; selected nav item"),
    ("textSecondary", "--muted-foreground",     "#9CA6A0", "#424D48", "Second lines, captions, table heads"),
    ("textTertiary",  "--placeholder",          "#8F9993", "#56615B", "Placeholders only"),
    ("borderSubtle",  "--border",               "#252B28", "#E0E4DF", "Hairlines: cards, tables, dividers (decorative)"),
    ("borderControl", "--input",                "#6F7A74", "#7A847F", "1 px edge of inputs, selects, checkbox, radio, switch track"),
    ("accent",        "--primary",              "#FF7A1F", "#FF7A1F", "The one main action; you; the selected stand"),
    ("accentHover",   "--primary-hover",        "#FF8F40", "#FF8F40", "Primary while hovered"),
    ("onAccent",      "--primary-foreground",   "#160E06", "#160E06", "Text and icons on primary"),
    ("accentBorder",  "--primary-edge",         "#FF7A1F", "#C4540C", "1 px edge of a primary fill (light: darker orange, 3:1)"),
    ("accentText",    "--primary-text",         "#FF8F40", "#A8420A", "Orange as text: the 'You' label only"),
    ("focusRing",     "--ring",                 "#FF8F40", "#B84D0A", "2 px focus ring, :focus-visible only"),
    ("danger",        "--destructive",          "#F2655A", "#B3261E", "Destructive actions, errors"),
    ("dangerTint",    "--destructive-tint",     "#331A18", "#FAE3E0", "Destructive Alert / Badge fill"),
    ("onDanger",      "--destructive-foreground","#1A0503", "#FFFFFF", "Text on a filled destructive button"),
    ("success",       "--success",              "#4ADE80", "#0F6B3A", "Success text and icons"),
    ("successTint",   "--success-tint",         "#13251A", "#E1F1E6", "Success Badge / Alert fill"),
    ("onSuccess",     "--success-foreground",   "#0A0C0B", "#FFFFFF", "Text on a success fill"),
    ("warning",       "--warning",              "#F5C04E", "#6B4C00", "Ask for a Hand, warning text"),
    ("warningTint",   "--warning-tint",         "#2A2310", "#FBEBC0", "Ask for a Hand wash, warning Badge"),
    ("info",          "--info",                 "#8EC5FF", "#1B5EA6", "Info text"),
    ("infoTint",      "--info-tint",            "#15212C", "#E1EBF6", "Info Badge / Alert fill"),
    ("fresh",         "--fresh",                "#4ADE80", "#157F3C", "Heard just now: solid ring, mesh dot"),
    ("stale",         "--stale",                "#F5C04E", "#8A6200", "Not heard lately: broken ring"),
    ("alert",         "--alert",                "#FF5A4E", "#C2281C", "Unread badge, north arrow"),
    ("onAlert",       "--alert-foreground",     "#1A0503", "#FFFFFF", "Text on alert"),
    ("wind",          "--wind",                 "#8EC5FF", "#1B5EA6", "Wind arrow"),
    ("mapLine",       "--map-line",             "#F4F2EA", "#F4F2EA", "Property line and area edges over imagery (both themes)"),
    ("mapCasing",     "--map-casing",           "#0A0C0B", "#0A0C0B", "Dark casing under the property line (both themes)"),
]
SURFACES = ["canvas", "plate", "raised", "pressed"]
TEXT_ON_SURFACES = ["text", "textSecondary", "textTertiary", "accentText", "success", "warning", "danger", "info"]
UI_ON_SURFACES = ["borderControl", "focusRing", "accentBorder", "fresh", "stale", "alert", "wind"]
PAIRS = [  # (fg, bg, kind) beyond the surface sweep, as THEME_CONTRAST_RULES lists them
    ("fresh", "plate", "text"), ("plate", "text", "text"),
    ("onAccent", "accent", "text"), ("onAccent", "accentHover", "text"),
    ("onSuccess", "success", "text"), ("onDanger", "danger", "text"), ("onAlert", "alert", "text"),
    ("success", "successTint", "text"), ("warning", "warningTint", "text"),
    ("danger", "dangerTint", "text"), ("info", "infoTint", "text"), ("text", "warningTint", "text"),
]
HUD_ALPHA = 0.92  # plate at 92% over the aerial (web may add blur; the app does not)

def ch(h): return [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
def lum(h):
    r, g, b = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in ch(h)]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
def ratio(a, b):
    x, y = sorted([lum(a), lum(b)], reverse=True); return (x + 0.05) / (y + 0.05)
def blend(fg, bg, a):
    return "#" + "".join(f"{round((f * a + b * (1 - a)) * 255):02X}" for f, b in zip(ch(fg), ch(bg)))

def theme(i): return {t[0]: t[2 + i] for t in TOKENS}

def checks(i):
    t = theme(i); out = []
    for fg in TEXT_ON_SURFACES:
        for bg in SURFACES: out.append((fg, bg, "text"))
    for fg in UI_ON_SURFACES:
        for bg in SURFACES: out.append((fg, bg, "ui"))
    out += PAIRS
    if i == 1:  # daylight body text 7:1 on every surface
        out += [(fg, bg, "body7") for fg in ("text", "textSecondary") for bg in SURFACES]
    rows = []
    for fg, bg, kind in out:
        r = ratio(t[fg], t[bg]); need = {"text": 4.5, "ui": 3, "body7": 7}[kind]
        rows.append((fg, bg, kind, r, need, r >= need))
    # HUD over the worst imagery: white ground (dark HUD), black ground (light HUD)
    ground = "#FFFFFF" if i == 0 else "#000000"
    hud = blend(t["plate"], ground, HUD_ALPHA)
    for fg in ("text", "textSecondary"):
        r = ratio(t[fg], hud); rows.append((fg, f"HUD {int(HUD_ALPHA*100)}% over {ground}", "text", r, 4.5, r >= 4.5))
    return rows

def css():
    names = {t[0]: t[1].split(" / ") for t in TOKENS}
    def block(i):
        lines = []
        for k, v in theme(i).items():
            for n in names[k]: lines.append(f"  {n}: {v};")
        t = theme(i)
        lines += [f"  --card-foreground: {t['text']};", f"  --popover-foreground: {t['text']};",
                  f"  --secondary-foreground: {t['text']};", f"  --accent-foreground: {t['text']};",
                  f"  --muted-foreground-strong: {t['text']};",
                  f"  --hud: {t['plate']}EB;",  # 0xEB = 92%
                  f"  --hud-border: {'rgba(255,255,255,0.10)' if i == 0 else 'rgba(0,0,0,0.10)'};",
                  f"  --shadow-xs: 0 1px 2px rgba(0,0,0,{0.4 if i == 0 else 0.05});",
                  f"  --shadow-md: 0 4px 12px rgba(0,0,0,{0.45 if i == 0 else 0.10}), 0 0 0 1px {'rgba(0,0,0,0.5)' if i == 0 else 'rgba(0,0,0,0.04)'};",
                  f"  --shadow-lg: 0 8px 24px rgba(0,0,0,{0.35 if i == 0 else 0.16});",
                  f"  --scrim: rgba(0,0,0,{0.6 if i == 0 else 0.4});",
                  f"  --map-halo: {t['plate']};"]
        return "\n".join(lines)
    return ("/* Generated by docs/design/tokens.py. Do not edit. */\n"
            f":root, .dark {{\n  color-scheme: dark;\n{block(0)}\n}}\n"
            f".light {{\n  color-scheme: light;\n{block(1)}\n}}\n")

def md():
    s = ["| theme.ts | shadcn variable | Field (dark) | Daylight (light) | Job |", "|---|---|---|---|---|"]
    for k, n, d, l, j in TOKENS: s.append(f"| `{k}` | `{n}` | `{d}` | `{l}` | {j} |")
    for i, name in ((0, "Field (dark)"), (1, "Daylight (light)")):
        rows = checks(i); bad = [r for r in rows if not r[5]]
        s += ["", f"**{name}: {len(rows)} pairs checked, {len(bad)} below the floor.**", "",
              "| Foreground | On | Rule | Ratio | Floor |", "|---|---|---|---|---|"]
        for fg, bg, kind, r, need, ok in rows:
            s.append(f"| `{fg}` | `{bg}` | {kind} | {r:.2f} | {need}{'' if ok else ' FAIL'} |")
    return "\n".join(s)

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    open(os.path.join(here, "mockups", "tokens.css"), "w").write(css())
    open(os.path.join(here, "contrast-table.md"), "w").write(md() + "\n")
    for i in (0, 1):
        for row in checks(i):
            if not row[5]: print("FAIL", i, row)
    print("ok")
