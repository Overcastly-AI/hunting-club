# @huntclub/pmtiles

A minimal [PMTiles v3](https://github.com/protomaps/PMTiles) writer and reader for club map packs and our own tile archives. Kept small on purpose: the `pmtiles` npm package is only a dev dependency, used by the tests to check our output.

## Entry points

| Export     | Module          | What                                                                                                         |
| ---------- | --------------- | ------------------------------------------------------------------------------------------------------------ |
| `.`        | `src/index.ts`  | Everything below                                                                                             |
| `./format` | `src/format.ts` | Constants and tile ID ↔ z/x/y (`tileIdToZxy`, `zxyToTileId`)                                                 |
| `./reader` | `src/reader.ts` | `openPmtiles` and `readPmtilesIndex` over a `RangeReader` (`fetchRangeReader` for HTTP range requests)       |
|            | `src/writer.ts` | `writePmtiles`: one archive from a set of tiles (Node)                                                       |
|            | `src/join.ts`   | `planJoin` / `writeJoin`: streams archives that each own their tiles into one, read by range (contour build) |

Used by `@huntclub/api` (the map-pack builder writes packs), `@huntclub/infra` (the tile archive builds), `@huntclub/app` and `@huntclub/web` (read packs) and `@huntclub/shared`.

## Scripts

```sh
npm test -w @huntclub/pmtiles   # Jest
npm run typecheck -w @huntclub/pmtiles
npm run lint -w @huntclub/pmtiles
```

## Rules

- No dependency on any other workspace, so every layer can import it. The reader runs in Node, React Native and the browser; the writer is Node only (`node:zlib`).
- Errors are typed: `PmtilesFormatError` for a malformed archive, `PmtilesMissingError` for one that is not there (a 404).
