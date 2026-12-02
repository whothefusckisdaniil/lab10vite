# Content and rights: what LastPick uses and on what basis

A review of every image, icon, font and data source on the site (December 2026).
Not legal advice — the conclusions are a developer's reading of public terms.
For the data sources' terms in detail see [`data-sources.md`](data-sources.md).

## Summary

| Material | Owner | Basis | Status |
|---|---|---|---|
| LastPick logo, icons, favicon (`public/brand`, `public/icons`, `favicon.*`) | LastPick | Own work | ✅ |
| Fonts Inter, Unbounded (`public/fonts`) | Their authors | SIL Open Font License 1.1 (self-hosting and bundling allowed) | ✅ |
| Hero portraits (`public/heroes/*.webp`, from Valve's Steam CDN) | Valve | Fan use of game content (see below) | ⚠️ tolerated, no written licence |
| Item and ability icons (hot-linked from Valve's CDN) | Valve | Same | ⚠️ |
| Rank medals (`public/ranks/*.webp`) | Valve | Same | ⚠️ |
| The names "Dota 2", "Steam", hero and item names | Valve (trademarks) | Nominative use to describe what the tool is about, with the disclaimer | ✅ with the disclaimer |
| Matchup statistics, hero builds | Aggregated from STRATZ | STRATZ API; attribution "Powered by STRATZ" shown in the footer | ✅ for a free site; ask STRATZ before monetizing (data-sources.md) |
| Matches, players | OpenDota (from Valve's API) | OpenDota public API; attribution in the footer | ✅ |
| Game minimap under the match map (`public/maps/minimap-*.webp`: 7.33 / 7.38 from OpenDota's ward-map images, 7.41 / 7.42 the game's own minimap as published by Liquipedia) | Valve | Fan use of game content, as the portraits; fetched and cut to the replay's square by `scripts/fetch-minimaps.mjs`. Liquipedia states Valve allowed *it* to use Dota 2 images — that permission is Liquipedia's, not ours | ⚠️ tolerated, no written licence |
| Match map schematic (`src/components/match/map/MapBase.tsx`) | LastPick | Own drawing: lanes, river and bases, no game art — the fallback before 7.33 or when the minimap fails to load | ✅ |
| Building positions on the match map (`src/match/map/buildings.json`) | Game data | Facts read from parsed replays through the STRATZ API (`scripts/fetch-buildings.mjs`); "Powered by STRATZ" is in the footer | ✅ |
| Screenshots on the public pages (`public/shots`) | LastPick (its own interface) | Own work; players' names, avatars and IDs replaced | ✅ |
| Open Graph cards (`public/og`, `og-image.png`) | LastPick | Own work (they include hero portraits — Valve content, as above) | ⚠️ as above |
| Steam avatars in profiles | Their users / Valve | Shown live from Steam's CDN for the profile the user looks up (as Steam itself does); not stored | ✅ |

## Valve game content (portraits, icons, medals)

- Valve has no published licence for using Dota 2 artwork on websites. In practice it tolerates fan
  sites and tools that use game art to describe the game (Dotabuff, OpenDota, STRATZ, Liquipedia all
  do), as long as they do not pretend to be official and do not sell the art itself.
- What LastPick does to stay on the right side: the art only illustrates game data (which hero, which
  item); it is never sold or offered for download as such; the footer, the About page, the Terms and
  the Privacy Policy say "Dota 2 … are trademarks and property of Valve Corporation. Not affiliated with
  or endorsed by Valve"; the LastPick logo and name do not use Valve marks ("Dota" is not in the name).
- **Risk grows with money.** Ads are common on such sites and rarely draw objections; selling access
  to features that show Valve art is riskier. If LastPick ever charges money, re-read Valve's current
  terms and consider asking Valve.
- **If Valve or anyone asks to remove something**: take it down promptly (contact@lastpick.pro is the
  address on the Contact page) — portraits can be replaced by hero names in one place
  (`src/components/HeroPortrait.tsx`); the minimap by deleting `public/maps/` (the match map falls back
  to its own schematic).

## Disclaimers on the site

- Footer of the app: "Dota 2 and its hero and rank artwork are trademarks and property of Valve
  Corporation. Not affiliated with or endorsed by Valve." (`footer.trademark`).
- About page, Terms ("Independence"), Privacy Policy ("Who we are"), the footer of every public page.

## Things to keep doing

- Keep the STRATZ and OpenDota attributions in the footer (required by their terms).
- Do not add Valve logos (the Dota 2 logo, Steam logo) to LastPick's own branding.
- Before monetizing: the checklist in `data-sources.md` → Monetization.
