| theme.ts | shadcn variable | Field (dark) | Daylight (light) | Job |
|---|---|---|---|---|
| `canvas` | `--background` | `#0A0C0B` | `#F6F7F5` | Page; tab bar; sidebar |
| `text` | `--foreground` | `#ECEEEC` | `#0E1412` | Words, readouts, icons |
| `plate` | `--card / --popover` | `#121614` | `#FFFFFF` | Cards, popovers, sheets, HUD (at 92%) |
| `raised` | `--muted / --secondary` | `#1A1F1C` | `#EFF1EE` | Secondary button, table head, selected row |
| `pressed` | `--accent` | `#232925` | `#E6E9E5` | Hover and pressed fill; selected nav item |
| `textSecondary` | `--muted-foreground` | `#9CA6A0` | `#424D48` | Second lines, captions, table heads |
| `textTertiary` | `--placeholder` | `#8F9993` | `#56615B` | Placeholders only |
| `borderSubtle` | `--border` | `#252B28` | `#E0E4DF` | Hairlines: cards, tables, dividers (decorative) |
| `borderControl` | `--input` | `#6F7A74` | `#7A847F` | 1 px edge of inputs, selects, checkbox, radio, switch track |
| `accent` | `--primary` | `#FF7A1F` | `#FF7A1F` | The one main action; you; the selected stand |
| `accentHover` | `--primary-hover` | `#FF8F40` | `#FF8F40` | Primary while hovered |
| `onAccent` | `--primary-foreground` | `#160E06` | `#160E06` | Text and icons on primary |
| `accentBorder` | `--primary-edge` | `#FF7A1F` | `#C4540C` | 1 px edge of a primary fill (light: darker orange, 3:1) |
| `accentText` | `--primary-text` | `#FF8F40` | `#A8420A` | Orange as text: the 'You' label only |
| `focusRing` | `--ring` | `#FF8F40` | `#B84D0A` | 2 px focus ring, :focus-visible only |
| `danger` | `--destructive` | `#F2655A` | `#B3261E` | Destructive actions, errors |
| `dangerTint` | `--destructive-tint` | `#331A18` | `#FAE3E0` | Destructive Alert / Badge fill |
| `onDanger` | `--destructive-foreground` | `#1A0503` | `#FFFFFF` | Text on a filled destructive button |
| `success` | `--success` | `#4ADE80` | `#0F6B3A` | Success text and icons |
| `successTint` | `--success-tint` | `#13251A` | `#E1F1E6` | Success Badge / Alert fill |
| `onSuccess` | `--success-foreground` | `#0A0C0B` | `#FFFFFF` | Text on a success fill |
| `warning` | `--warning` | `#F5C04E` | `#6B4C00` | Ask for a Hand, warning text |
| `warningTint` | `--warning-tint` | `#2A2310` | `#FBEBC0` | Ask for a Hand wash, warning Badge |
| `info` | `--info` | `#8EC5FF` | `#1B5EA6` | Info text |
| `infoTint` | `--info-tint` | `#15212C` | `#E1EBF6` | Info Badge / Alert fill |
| `fresh` | `--fresh` | `#4ADE80` | `#157F3C` | Heard just now: solid ring, mesh dot |
| `stale` | `--stale` | `#F5C04E` | `#8A6200` | Not heard lately: broken ring |
| `alert` | `--alert` | `#FF5A4E` | `#C2281C` | Unread badge, north arrow |
| `onAlert` | `--alert-foreground` | `#1A0503` | `#FFFFFF` | Text on alert |
| `wind` | `--wind` | `#8EC5FF` | `#1B5EA6` | Wind arrow |
| `mapLine` | `--map-line` | `#F4F2EA` | `#F4F2EA` | Property line and area edges over imagery (both themes) |
| `mapCasing` | `--map-casing` | `#0A0C0B` | `#0A0C0B` | Dark casing under the property line (both themes) |

**Field (dark): 74 pairs checked, 0 below the floor.**

| Foreground | On | Rule | Ratio | Floor |
|---|---|---|---|---|
| `text` | `canvas` | text | 16.82 | 4.5 |
| `text` | `plate` | text | 15.65 | 4.5 |
| `text` | `raised` | text | 14.33 | 4.5 |
| `text` | `pressed` | text | 12.72 | 4.5 |
| `textSecondary` | `canvas` | text | 7.83 | 4.5 |
| `textSecondary` | `plate` | text | 7.28 | 4.5 |
| `textSecondary` | `raised` | text | 6.66 | 4.5 |
| `textSecondary` | `pressed` | text | 5.92 | 4.5 |
| `textTertiary` | `canvas` | text | 6.68 | 4.5 |
| `textTertiary` | `plate` | text | 6.21 | 4.5 |
| `textTertiary` | `raised` | text | 5.69 | 4.5 |
| `textTertiary` | `pressed` | text | 5.05 | 4.5 |
| `accentText` | `canvas` | text | 8.65 | 4.5 |
| `accentText` | `plate` | text | 8.04 | 4.5 |
| `accentText` | `raised` | text | 7.36 | 4.5 |
| `accentText` | `pressed` | text | 6.54 | 4.5 |
| `success` | `canvas` | text | 11.26 | 4.5 |
| `success` | `plate` | text | 10.47 | 4.5 |
| `success` | `raised` | text | 9.59 | 4.5 |
| `success` | `pressed` | text | 8.51 | 4.5 |
| `warning` | `canvas` | text | 11.71 | 4.5 |
| `warning` | `plate` | text | 10.89 | 4.5 |
| `warning` | `raised` | text | 9.97 | 4.5 |
| `warning` | `pressed` | text | 8.85 | 4.5 |
| `danger` | `canvas` | text | 6.34 | 4.5 |
| `danger` | `plate` | text | 5.90 | 4.5 |
| `danger` | `raised` | text | 5.40 | 4.5 |
| `danger` | `pressed` | text | 4.79 | 4.5 |
| `info` | `canvas` | text | 10.82 | 4.5 |
| `info` | `plate` | text | 10.07 | 4.5 |
| `info` | `raised` | text | 9.22 | 4.5 |
| `info` | `pressed` | text | 8.18 | 4.5 |
| `borderControl` | `canvas` | ui | 4.40 | 3 |
| `borderControl` | `plate` | ui | 4.10 | 3 |
| `borderControl` | `raised` | ui | 3.75 | 3 |
| `borderControl` | `pressed` | ui | 3.33 | 3 |
| `focusRing` | `canvas` | ui | 8.65 | 3 |
| `focusRing` | `plate` | ui | 8.04 | 3 |
| `focusRing` | `raised` | ui | 7.36 | 3 |
| `focusRing` | `pressed` | ui | 6.54 | 3 |
| `accentBorder` | `canvas` | ui | 7.53 | 3 |
| `accentBorder` | `plate` | ui | 7.00 | 3 |
| `accentBorder` | `raised` | ui | 6.41 | 3 |
| `accentBorder` | `pressed` | ui | 5.69 | 3 |
| `fresh` | `canvas` | ui | 11.26 | 3 |
| `fresh` | `plate` | ui | 10.47 | 3 |
| `fresh` | `raised` | ui | 9.59 | 3 |
| `fresh` | `pressed` | ui | 8.51 | 3 |
| `stale` | `canvas` | ui | 11.71 | 3 |
| `stale` | `plate` | ui | 10.89 | 3 |
| `stale` | `raised` | ui | 9.97 | 3 |
| `stale` | `pressed` | ui | 8.85 | 3 |
| `alert` | `canvas` | ui | 6.38 | 3 |
| `alert` | `plate` | ui | 5.93 | 3 |
| `alert` | `raised` | ui | 5.43 | 3 |
| `alert` | `pressed` | ui | 4.82 | 3 |
| `wind` | `canvas` | ui | 10.82 | 3 |
| `wind` | `plate` | ui | 10.07 | 3 |
| `wind` | `raised` | ui | 9.22 | 3 |
| `wind` | `pressed` | ui | 8.18 | 3 |
| `fresh` | `plate` | text | 10.47 | 4.5 |
| `plate` | `text` | text | 15.65 | 4.5 |
| `onAccent` | `accent` | text | 7.33 | 4.5 |
| `onAccent` | `accentHover` | text | 8.42 | 4.5 |
| `onSuccess` | `success` | text | 11.26 | 4.5 |
| `onDanger` | `danger` | text | 6.36 | 4.5 |
| `onAlert` | `alert` | text | 6.40 | 4.5 |
| `success` | `successTint` | text | 9.22 | 4.5 |
| `warning` | `warningTint` | text | 9.31 | 4.5 |
| `danger` | `dangerTint` | text | 5.21 | 4.5 |
| `info` | `infoTint` | text | 9.01 | 4.5 |
| `text` | `warningTint` | text | 13.38 | 4.5 |
| `text` | `HUD 92% over #FFFFFF` | text | 12.64 | 4.5 |
| `textSecondary` | `HUD 92% over #FFFFFF` | text | 5.88 | 4.5 |

**Daylight (light): 82 pairs checked, 0 below the floor.**

| Foreground | On | Rule | Ratio | Floor |
|---|---|---|---|---|
| `text` | `canvas` | text | 17.33 | 4.5 |
| `text` | `plate` | text | 18.63 | 4.5 |
| `text` | `raised` | text | 16.40 | 4.5 |
| `text` | `pressed` | text | 15.21 | 4.5 |
| `textSecondary` | `canvas` | text | 8.19 | 4.5 |
| `textSecondary` | `plate` | text | 8.80 | 4.5 |
| `textSecondary` | `raised` | text | 7.75 | 4.5 |
| `textSecondary` | `pressed` | text | 7.19 | 4.5 |
| `textTertiary` | `canvas` | text | 6.00 | 4.5 |
| `textTertiary` | `plate` | text | 6.45 | 4.5 |
| `textTertiary` | `raised` | text | 5.68 | 4.5 |
| `textTertiary` | `pressed` | text | 5.27 | 4.5 |
| `accentText` | `canvas` | text | 5.67 | 4.5 |
| `accentText` | `plate` | text | 6.09 | 4.5 |
| `accentText` | `raised` | text | 5.36 | 4.5 |
| `accentText` | `pressed` | text | 4.97 | 4.5 |
| `success` | `canvas` | text | 6.14 | 4.5 |
| `success` | `plate` | text | 6.59 | 4.5 |
| `success` | `raised` | text | 5.81 | 4.5 |
| `success` | `pressed` | text | 5.39 | 4.5 |
| `warning` | `canvas` | text | 7.35 | 4.5 |
| `warning` | `plate` | text | 7.90 | 4.5 |
| `warning` | `raised` | text | 6.95 | 4.5 |
| `warning` | `pressed` | text | 6.45 | 4.5 |
| `danger` | `canvas` | text | 6.08 | 4.5 |
| `danger` | `plate` | text | 6.54 | 4.5 |
| `danger` | `raised` | text | 5.75 | 4.5 |
| `danger` | `pressed` | text | 5.34 | 4.5 |
| `info` | `canvas` | text | 6.11 | 4.5 |
| `info` | `plate` | text | 6.57 | 4.5 |
| `info` | `raised` | text | 5.78 | 4.5 |
| `info` | `pressed` | text | 5.36 | 4.5 |
| `borderControl` | `canvas` | ui | 3.60 | 3 |
| `borderControl` | `plate` | ui | 3.86 | 3 |
| `borderControl` | `raised` | ui | 3.40 | 3 |
| `borderControl` | `pressed` | ui | 3.16 | 3 |
| `focusRing` | `canvas` | ui | 4.76 | 3 |
| `focusRing` | `plate` | ui | 5.12 | 3 |
| `focusRing` | `raised` | ui | 4.50 | 3 |
| `focusRing` | `pressed` | ui | 4.18 | 3 |
| `accentBorder` | `canvas` | ui | 4.23 | 3 |
| `accentBorder` | `plate` | ui | 4.54 | 3 |
| `accentBorder` | `raised` | ui | 4.00 | 3 |
| `accentBorder` | `pressed` | ui | 3.71 | 3 |
| `fresh` | `canvas` | ui | 4.73 | 3 |
| `fresh` | `plate` | ui | 5.08 | 3 |
| `fresh` | `raised` | ui | 4.47 | 3 |
| `fresh` | `pressed` | ui | 4.15 | 3 |
| `stale` | `canvas` | ui | 5.11 | 3 |
| `stale` | `plate` | ui | 5.49 | 3 |
| `stale` | `raised` | ui | 4.83 | 3 |
| `stale` | `pressed` | ui | 4.48 | 3 |
| `alert` | `canvas` | ui | 5.41 | 3 |
| `alert` | `plate` | ui | 5.81 | 3 |
| `alert` | `raised` | ui | 5.12 | 3 |
| `alert` | `pressed` | ui | 4.75 | 3 |
| `wind` | `canvas` | ui | 6.11 | 3 |
| `wind` | `plate` | ui | 6.57 | 3 |
| `wind` | `raised` | ui | 5.78 | 3 |
| `wind` | `pressed` | ui | 5.36 | 3 |
| `fresh` | `plate` | text | 5.08 | 4.5 |
| `plate` | `text` | text | 18.63 | 4.5 |
| `onAccent` | `accent` | text | 7.33 | 4.5 |
| `onAccent` | `accentHover` | text | 8.42 | 4.5 |
| `onSuccess` | `success` | text | 6.59 | 4.5 |
| `onDanger` | `danger` | text | 6.54 | 4.5 |
| `onAlert` | `alert` | text | 5.81 | 4.5 |
| `success` | `successTint` | text | 5.63 | 4.5 |
| `warning` | `warningTint` | text | 6.67 | 4.5 |
| `danger` | `dangerTint` | text | 5.33 | 4.5 |
| `info` | `infoTint` | text | 5.45 | 4.5 |
| `text` | `warningTint` | text | 15.74 | 4.5 |
| `text` | `canvas` | body7 | 17.33 | 7 |
| `text` | `plate` | body7 | 18.63 | 7 |
| `text` | `raised` | body7 | 16.40 | 7 |
| `text` | `pressed` | body7 | 15.21 | 7 |
| `textSecondary` | `canvas` | body7 | 8.19 | 7 |
| `textSecondary` | `plate` | body7 | 8.80 | 7 |
| `textSecondary` | `raised` | body7 | 7.75 | 7 |
| `textSecondary` | `pressed` | body7 | 7.19 | 7 |
| `text` | `HUD 92% over #000000` | text | 15.62 | 4.5 |
| `textSecondary` | `HUD 92% over #000000` | text | 7.38 | 4.5 |
