# It's Just Chemistry

A small abstract game about what a brain feels like on a different set of hormones.

**Play it: https://harryf.github.io/its-just-chemistry/**

You fly through one field: lights come out of the depth to be gathered, dark shapes come at you, and now and then one thing pulls. The field never changes. Only the chemistry that reads it changes. The start screen has three doors:

- **Testosterone:** a drive builds from nothing. One lure lights up, the tunnel goes dark except for the way ahead and a tether drags you toward it. Hazards look dim until they are close. Each hit turns the gain up; a miss flattens the field.
- **Oestradiol and progesterone:** one cycle in about two minutes. Sparse and quiet, then threads grow between the lights and the whole field arrives in full colour, then a warm padded haze, then a raw stretch where every hazard looks bigger than it is.
- **Other brains:** share your chemistry under a name (`?n=` plus `&x=`). Whoever opens the link keeps that brain on their start screen, can play it, and can let it meet their own: one dial at a time, with a line of advice for each difference and each match (`src/meet.ts`). The advice is plain common sense written for this game, not taken from studies. "Watch them meet" puts both brains in one field for a minute, each on autopilot by its own dials (`src/duet.ts`), then says what happened. "Forget everything on this device" on the info page clears what is stored; so does opening the page with `?reset=1`.
- **Find your chemistry:** the game finds it from how you play. One run of about 70 seconds stages eight small moments (a lure, a swarm, two bangs, two shapes flying straight at you, a quiet and a loud stretch, a sparkle on the far side, a lure that slips away) and reads eight dials from where you steer (`src/learn.ts`). It is a guess from a minute of play, not a measurement. Eight sliders show what it found and set how the same field is read for you; "Let the game find it" there runs it again. Play at any point: what you have not answered sits in the middle. In the game the sliders button brings you back to change them. The answers become a shape, and a link (`?x=` plus eight characters) that lets a friend play your reading: "This is how my brain works. Compare yours with mine:".

In the game there are two buttons, quit and share, and no captions: small signs show what just happened. Space swaps the chemistry on a keyboard.

Inside another app (a link opened from Instagram and the like) tilt is off, since those built-in browsers give jumpy readings; the start screen offers "Open in browser" there. On a phone, tilt it to steer, or drag anywhere on the screen: the body moves by as much as your finger does, so your hand need not cover it.

Wear headphones. The sound carries half of it.

## Install it

The page is an installable web app and works offline after the first visit.

- **iPhone or iPad:** open the link in Safari, Share, Add to Home Screen.
- **Android:** open the link in Chrome, menu, Add to Home screen.
- **Laptop:** in Chrome, Edge or Brave use the install icon in the address bar. In Safari: File, Add to Dock.

## What it is not

It is not a validated simulation. Each effect is tied to a hormone finding. The info page in the game (the "i" on the start screen) names the finding, grades the evidence and links the papers. Much of that evidence comes from rats or from small single dose studies, and the page says where. The pictures and sounds are an interpretation.

The sliders are a toy, not a test.

Hormones shift averages. People overlap far more than they differ, and every brain runs on both sets of hormones.

Neither chemistry owns a colour: the hues are drawn at random.

## Build

Needs [bun](https://bun.sh).

```
bun test          # 15 tests on the chemistry model and the field
bun build.ts      # bundles src/ into index.html
bun scripts/icon.ts
```

`src/chem.ts` holds the hormone curves and the personal dials and turns them into one vector of numbers. `src/sim.ts` is the field, with depth. `src/render.ts` (a tunnel shader plus a 2D layer in perspective) and `src/audio.ts` draw and play that vector, so neither knows which chemistry is on. `src/art.ts` draws the doors, the personal shape and the share card.

How the learning run reads a player, with sources and limits, is explained for non experts in `how/index.html` (live under `/how/`).
