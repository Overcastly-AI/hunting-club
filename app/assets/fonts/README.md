# Fonts

| File                                                                | What                                                                                                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Archivo-Variable.ttf`                                              | Archivo variable font, axes `wght` 100–900 and `wdth` 62–125. Unmodified copy of `ofl/archivo/Archivo[wdth,wght].ttf` from [google/fonts](https://github.com/google/fonts). |
| `Archivo-Regular.ttf`, `Archivo-Medium.ttf`, `Archivo-SemiBold.ttf` | Static cuts at `wght` 400, 500 and 600, `wdth` 100 (normal width), made from `Archivo-Variable.ttf` (see below). The app loads and draws with only these.                   |
| `Archivo-ExtraBold.ttf`                                             | Static cut at `wght` 800, `wdth` 100, made the same way: the wordmark's weight only (`UI_BRAND_WEIGHT`, the first-run header), matching the web brand.                      |
| `Archivo-OFL.txt`                                                   | The license of all four: SIL Open Font License 1.1. Ship it with the app.                                                                                                   |

Source: google/fonts `main`, built from [Omnibus-Type/Archivo](https://github.com/Omnibus-Type/Archivo) commit `b5d63988ce19d044d3e10362de730af00526b672`.
SHA-256 of the variable TTF: `0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053`.

The static cuts (redesign spec 2: "static 400/500/600 cuts, generated from the variable file with
fonttools `instancer` at wdth 100"), made with fonttools 4.69 (a build-time tool, not an app
dependency), from this folder:

```sh
for cut in 400:Regular 500:Medium 600:SemiBold 800:ExtraBold; do
  fonttools varLib.instancer Archivo-Variable.ttf wght=${cut%%:*} wdth=100 \
    --static --update-name-table -o Archivo-${cut##*:}.ttf
done
```

SHA-256: Regular `f53c7e8cca649efb7a03e00c0118d98e1c0200adafded28c7bd6e516af654059`, Medium
`ed9af76bdb82254b5cb442336880489be7ba9a1d697eba7113b7f32cec4610d5`, SemiBold
`a970a72f0e28bde3b74fc762c0e99073f3808b07796ed5e51320dfd8cebb2194`, ExtraBold (fonttools 4.69.1,
2026-12-18) `a7439e10c8c9987dd4d12ab4cdb042c83773aa1e458e47164c57fc943b1486fc`.

The app loads only the four static cuts, once, with expo-font (`src/app/_layout.tsx`,
`src/theme/fonts.ts`). They are one family each (`UI_FONT_FACES` in `@huntclub/design`, `uiText()`
in `src/theme/ui.ts`), so neither platform picks or fakes a weight. The variable file is not loaded
or bundled by the app: it stays here as the cuts' source and for the web font subset
(`packages/design/fonts`), the site's share images (`site/src/og.ts`) and the design mockups.
