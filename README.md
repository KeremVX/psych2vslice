# Psych2VSlice

> **Beta:** Bu araç geliştirme aşamasındadır; bazı mod içerikleri henüz doğru dönüştürülmeyebilir. Dışa aktarılan dosyaları oyunda kullanmadan önce kontrol edin.

Convert **Friday Night Funkin' Psych Engine** mods to the **V-Slice** (Polymod) format, including Freeplay registration. Everything runs in your browser: drop a mod folder or a `.zip`, check the result, download a Polymod `.zip`.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-38bdf8?logo=tailwindcss&logoColor=white)
![Client-side only](https://img.shields.io/badge/runs-100%25_in_your_browser-3fb950)

## Features

- **Charts.** Psych charts become V-Slice `-chart.json` (v2.0.0) and `-metadata.json` (v2.2.2) files, with every difficulty, BPM change, scroll speed and camera focus.
- **Freeplay.** A level file registers every song, together with its ratings, album, note style and preview range. Capsule icons are drawn from the health icons.
- **Characters and stages.** Animation offsets, health icons, flips and stage positions are converted to V-Slice JSON.
- **Lua to HScript.** A rule-based transpiler turns Psych Lua into `.hxc` scripts. Anything it cannot translate is left as a `// TODO:` comment and reported.
- **Audio and assets.** `Inst.ogg` and vocal tracks are renamed the way V-Slice expects. Everything else is moved under your mod's id so nothing collides with the base game.
- **Inspector.** Edit the title, artist, album id, difficulty ratings (1 to 10) and preview range (ms) before you export. A lane chart shows what Freeplay will play.
- **Live preview.** Every generated file is shown in tabs with syntax highlighting and a Copy button, next to its validation warnings.
- **Clear errors.** Malformed JSON, a missing `Inst.ogg` and charts without `mustHitSection` are called out in an alert, with the exact file.
- **One-click export.** The download is a ready-to-use Polymod package with a `_polymod_meta.json`.
- **Private.** Nothing is uploaded. There is no server, no analytics and no network request after the page has loaded.

## Quick start

You need Node.js 22 or newer.

```bash
git clone <this repository>
cd psych2vslice
npm install
npm run dev
```

Open the address that Vite prints (usually <http://localhost:5173>).

| Command             | What it does                                           |
| ------------------- | ------------------------------------------------------ |
| `npm run dev`       | Start the development server.                          |
| `npm run build`     | Type-check, then build the static site into `dist/`.   |
| `npm run preview`   | Serve the production build locally.                    |
| `npm run typecheck` | Run the TypeScript compiler without emitting files.    |
| `npm test`          | Run the unit and integration tests (Node's test runner). |

## Using the converter

1. **Drop your mod.** Drag the Psych Engine mod folder (or its `.zip`) onto the page, or use *Choose zip or files* / *Choose folder*. A single chart `.json` or `.lua` file works too. The app finds the mod root by looking for Psych's folders (`data/`, `characters/`, `stages/`, `songs/`, `images/`, `scripts/`, `weeks/`) and shows which ones it found. If an upload contains several mods, pick the right one from the list.
2. **Check the mod settings.** Mod id, title, author, license, `api_version`, level name and a few options. The defaults work for the current game.
3. **Check each song.** Title, artist, charter, song id, album id, note style, which difficulties to include with a 1 to 10 rating each, and the preview start and end in milliseconds.
4. **Read the preview and the problems.** Errors need a look before you ship. Warnings and notes tell you what could not be converted automatically.
5. **Download.** The zip is named `<mod-id>-vslice.zip`.

## Installing the converted mod

Mods live in the `mods` folder next to the V-Slice game executable.

1. Leave *Put the files in a `<mod-id>/` folder* ticked (the default) and extract the downloaded zip into `mods/`. You should end up with `mods/<mod-id>/_polymod_meta.json`.
   If you unticked it, create `mods/<mod-id>/` yourself and extract the zip into that folder.
2. Start the game. V-Slice loads every folder in `mods/` that contains a `_polymod_meta.json`. If your version of the game has a mods menu, make sure the mod is enabled there.
3. Open **Freeplay**. Your songs are listed with the capsule icon, rating and album you set in the inspector.

The zip also contains `_psych2vslice/report.json`, a machine-readable summary of the conversion. The game ignores it, so you can delete it.

## What is converted

| Psych Engine | V-Slice output |
| --- | --- |
| `data/<song>/<song>.json`, `<song>-easy.json`, `<song>-hard.json` and other `<song>-<difficulty>.json` charts | `data/songs/<id>/<id>-chart.json` (all difficulties in one file) and `<id>-metadata.json` |
| `data/<song>/events.json` and events inside the chart | `events` in the chart |
| `songs/<song>/Inst.ogg`, `Voices.ogg`, `Voices-Player.ogg`, `Voices-Opponent.ogg` | `songs/<id>/Inst.ogg`, `Voices.ogg` or `Voices-<characterId>.ogg` |
| `characters/<id>.json` with `images/characters/<id>.png` and `.xml` | `data/characters/<id>.json` with the sprite sheet under `shared/images/<mod-id>/characters/` |
| `images/icons/icon-<id>.png` | `images/icons/icon-<id>.png` and a drawn Freeplay icon, `images/freeplay/icons/<id>pixel.png` |
| `stages/<id>.json` and `stages/<id>.lua` | `data/stages/<id>.json` and a `Stage` script |
| `weeks/<id>.json` | `data/levels/<mod-id>.json`, or one level per week if you ask for it |
| Song, stage and global `.lua` scripts | `scripts/<mod-id>/*.hxc` |
| Other images, sounds and music | `images/<mod-id>/`, `sounds/<mod-id>/`, `music/<mod-id>/` |

### Charts

- Sections are converted to absolute millisecond times, including BPM changes.
- `mustHitSection` decides who owns a note. V-Slice lanes 0 to 3 belong to the player and 4 to 7 to the opponent. Camera focus follows the sections, including Psych's girlfriend sections.
- Sustain lengths are kept. Psych's *Alt Animation* notes and `altAnim` sections become the note kind `alt-animation`, which a small generated module plays as the `-alt` animation.
- Other note types are kept as note kinds (`hurt-note`, for example). V-Slice has no behaviour for them, and the report says so.
- Per-difficulty scroll speeds are kept.

### Events

| Psych event | V-Slice event |
| --- | --- |
| Camera Follow Pos | `FocusCamera` |
| Play Animation | `PlayAnimation` |
| Hey! | `PlayAnimation` (`hey` on the player, `cheer` on the girlfriend) |
| Change Scroll Speed | `ScrollSpeed` |

Every other event has no V-Slice equivalent. It is dropped, and the problems list says how many of each kind. The full list is in `_psych2vslice/report.json`.

### Characters

Offsets, frame rates, loops, scale, camera offsets, `singTime` and health icons are converted. Psych flips player sprites while the game runs and V-Slice reads the flag as written, so the converter applies that rule for you. A character that is used on both sides gets a second `-player` copy. You can override the facing per character in *Mod settings*.

Ids that clash with a base-game character (`bf`, `dad`, `gf`, ...) get your mod id as a prefix, so the base game keeps working.

### Stages

Psych stage JSON only stores positions, zoom and camera offsets, so those become the V-Slice stage file. The sprites are created by the stage's Lua file, which is converted to a `Stage` script. Stage positions are recalculated from sprite sizes, because V-Slice positions characters by their feet and Psych by their top-left corner.

### Lua scripts

The transpiler masks strings and comments, maps Psych hooks (`onCreate`, `onUpdate`, `onBeatHit`, `onStepHit`, `onSongStart`, `onEndSong`, `goodNoteHit`, `opponentNoteHit` and `noteMiss`) to the matching V-Slice script events (`onCreate`, `onUpdate`, `onBeatHit`, `onStepHit`, `onSongStart`, `onSongEnd`, `onNoteHit` and `onNoteMiss`) and adds a small compatibility layer with only the helpers that script uses (`makeLuaSprite`, `addLuaSprite`, `setProperty`, `doTweenX`, `runTimer`, `cameraFlash`, `playSound` and more).

It is a **starting point, not a finished port**. Unsupported calls (text objects, shaders, videos, `runHaxeCode`, custom keybinds and so on) are kept as `// TODO:` lines with the original code, and every script that contains one gets a warning. Broken or unbalanced Lua never makes the converter crash; the output is marked with a warning and an `// ERROR:` banner instead.

## V-Slice Freeplay compatibility notes

- **Freeplay is built from levels.** V-Slice lists a song in Freeplay when it belongs to a file in `data/levels/`. The converter always writes one. It sets `visible` to `false` unless you switch on *Show the level in the Story menu* and your mod has a week image, so your songs show up in Freeplay without needing a Story Mode week.
- **Capsules.** Each song uses its metadata for the title, artist, ratings, album, `previewStart` and `previewEnd`. The capsule icon is the opponent's pixel icon, `images/freeplay/icons/<characterId>pixel.png`, drawn from the health icon in your browser.
- **Preview range.** The inspector writes `previewStart` and `previewEnd` into `playData`, which is where V-Slice reads them. The default is 0 to 15 seconds, shortened for songs that are shorter than that.
- **Ratings.** One rating from 1 to 10 per difficulty. Freeplay lists difficulties in the order easy, normal, hard, then any others.
- **Audio format.** The game plays `.ogg`. Convert other formats first.
- **`api_version`.** The default is `0.8.0`, which the current V-Slice docs use. V-Slice refuses mods older than `0.6.3`, and the form warns you if you type one.
- **Strict parsing.** V-Slice rejects data files with unknown fields, so the converter only writes documented fields. A test enforces this.
- **Ids.** Song ids are lowercase with dashes. Two songs that would end up with the same id get a numeric suffix.

## Output layout

```text
<mod-id>/
  _polymod_meta.json
  _polymod_icon.png
  _psych2vslice/report.json
  data/
    levels/<mod-id>.json
    songs/<id>/<id>-metadata.json
    songs/<id>/<id>-chart.json
    characters/<character>.json
    stages/<stage>.json
  songs/<id>/Inst.ogg
  songs/<id>/Voices-<character>.ogg
  images/icons/icon-<character>.png
  images/freeplay/icons/<character>pixel.png
  images/storymenu/titles/<mod-id>.png
  images/<mod-id>/...
  shared/images/<mod-id>/characters/<character>.png
  shared/images/<mod-id>/characters/<character>.xml
  sounds/<mod-id>/...
  music/<mod-id>/...
  scripts/<mod-id>/<Script>.hxc
```

## Limitations

- **Not converted:** shaders, videos, fonts, custom events and custom note types. They are listed in the app and left behind.
- **Lua is best effort.** Expect to finish the scripts by hand. Text objects, shaders, video cutscenes, dialogue and arbitrary Haxe code have no automatic translation.
- **Unknown events** are dropped, and unknown note types are kept as kinds without behaviour.
- **Sprite sheets** must be Sparrow atlases (`.png` with `.xml`), which is what Psych uses by default.
- Archives other than `.zip` (`.rar`, `.7z`) are not opened. Extract them first.

### Heuristics worth double-checking

Some details are not documented well enough to be sure of, so check them in the game the first time:

- The path and name of the Freeplay pixel icon (`images/freeplay/icons/<character>pixel.png`).
- Which health icon file is used when an icon is missing or oddly named.
- The role-based `flipX` rule, and `singTime` rounding.
- The names of the V-Slice script APIs that the Lua compatibility layer calls (`FunkinSprite`, `Stage`, `BaseCharacter`, `PlayState`, ...). They are in `src/converters/luaShims.ts`, which is the one place to edit if a game update renames them.
- The BF animation name `hey`, used by the *Hey!* event. A missing animation is ignored by the game.
- The default album id `volume1`.

## Project structure

```text
src/
  converters/     chart, event, character, stage, Lua, Freeplay and metadata converters,
                  plus the validator that checks the generated files
  io/             zip and folder loading, Psych mod analysis, virtual file system, zip export
  hooks/          useConverter: the app's state and actions
  components/     drop zone, inspectors, code previewer, problems list, export bar
  utils/          ids, paths, timing, syntax highlighting, formatting
  types/          Psych and V-Slice data types
tests/            unit and integration tests with an in-memory Psych mod fixture
```

The converters never touch the DOM, so they also run under Node. That is how the tests exercise them.

## Development

```bash
npm test            # converters, loader, exporter, validator and UI helpers
npm run typecheck   # strict TypeScript
npm run build       # production build in dist/
```

`dist/` is a static site with relative paths. Serve it from any static host (GitHub Pages, Netlify, itch.io, `npx serve dist`). Opening `index.html` straight from disk does not work, because browsers do not run module scripts from `file://`.

To add support for another Psych event, edit `src/converters/eventConverter.ts`. To teach the Lua transpiler a new function, add a shim to `src/converters/luaShims.ts` and a test to `tests/lua.test.ts`.

## Privacy

Files are read with the browser's File APIs, converted in memory and zipped in memory. The page makes no network requests after it has loaded, and it uses system fonts only.

## License

[MIT](LICENSE). Psych2VSlice is an independent tool. It is not affiliated with or endorsed by Funkin' Crew Inc., the Psych Engine team or the makers of Polymod. Friday Night Funkin' is a trademark of its owners. Convert only mods that you made or that you have permission to convert.
