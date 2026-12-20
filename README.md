# It's Just Chemistry

A small abstract game about what a brain feels like on a different set of hormones.

**Play it: https://harryf.github.io/its-just-chemistry/**

There is one field: drifting lights to gather, dark shapes that cost you light, and your own glowing body. The field never changes. Only the chemistry that reads it changes.

- **Testosterone:** a drive builds from nothing. One lure lights up, the edges go dark and a tether drags you toward it. Hazards look dim. Each hit turns the gain up; a miss flattens the field.
- **Oestradiol and progesterone:** one cycle in about two minutes. Sparse and quiet, then threads grow between the lights and the whole field arrives in full colour, then a warm padded haze, then a raw stretch where every hazard looks bigger than it is.

Press Space, or the Swap button, and the same field flips to the other chemistry.

Wear headphones. The sound carries half of it.

## Install it

The page is an installable web app and works offline after the first visit.

- **iPhone or iPad:** open the link in Safari, Share, Add to Home Screen.
- **Android:** open the link in Chrome, menu, Add to Home screen.
- **Laptop:** in Chrome, Edge or Brave use the install icon in the address bar. In Safari: File, Add to Dock.

## What it is not

It is not a validated simulation. Each effect is tied to a hormone finding, and the Notes panel in the game says which and how strong the evidence is. Those grades are a summary from memory, not a list of citations. The pictures and sounds are an interpretation.

Hormones shift averages. Two brains on the same chemistry differ more than the two averages do, and every brain runs on both sets of hormones.

The game has no words about society, roles or people. Neither chemistry owns a colour: the hues are drawn at random.

## Build

Needs [bun](https://bun.sh).

```
bun test          # 11 tests on the chemistry model and the field
bun build.ts      # bundles src/ into index.html
bun scripts/icon.ts
```

`src/chem.ts` holds the hormone curves and turns them into one vector of numbers. `src/sim.ts` is the field. `src/render.ts` and `src/audio.ts` draw and play that vector, so neither knows which chemistry is on.
