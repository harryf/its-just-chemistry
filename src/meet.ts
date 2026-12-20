// Two chemistries meet: where the dials differ, where they match, and a line of advice for each.
// Written from the side of "me" about "them". A toy read from a minute of play, not a verdict. Pure: no DOM.
import { Profile, Trait, TRAITS } from "./chem";

type Lines = { more: string; less: string; high: string; low: string; mid: string };
// {n} is the other person's name. more: their dial is higher than mine. less: lower. high, low, mid: we match.
export const TIPS: Record<Trait, Lines> = {
  drive: {
    more: "When {n} wants something, it takes the wheel. Do not stand in the road. Ask where it is going, and say early if you need a stop.",
    less: "Your wanting arrives faster than {n}'s. Say what you want, then give it time. A slow yes from {n} is still a yes.",
    high: "Two engines, one road. Decide who steers before you both floor it.",
    low: "Neither of you pushes. Calm, until nobody books the table. Take turns deciding.",
    mid: "You want things at the same pace. Easy to plan together.",
  },
  hop: {
    more: "{n} is already at the next shiny thing. It is not boredom with you. Ask: park that, or follow it?",
    less: "You jump, {n} finishes. Say when you are jumping, and come back to close what you opened together.",
    high: "You will start ten things together. Pick one to finish and call the rest a list.",
    low: "You both stay the course. Plan a surprise now and then so the course stays fun.",
    mid: "You change course about as often as each other. Nobody gets left behind.",
  },
  wide: {
    more: "{n} takes in the whole room at once. When you need all of their attention, say so plainly and pick a quiet place.",
    less: "{n} runs a laser: on one thing, the rest goes dark. Do not talk into the beam. Wait for the gap, or touch their arm first.",
    high: "Two lanterns: you both notice everything. Agree on the one thing that matters today.",
    low: "Two lasers. Great side by side on separate things. Set a time to look up at each other.",
    mid: "Your attention is about as wide as {n}'s. You will notice the same things.",
  },
  link: {
    more: "For {n}, one thought brings a swarm. The detour is the route. Ask where it connects, not what the point is.",
    less: "{n} takes one thought at a time. Give your headline first, then the swarm if they ask.",
    high: "Your talks will wander for hours. Write the decision down before the next tangent.",
    low: "You both go point by point. Leave room for a silly what-if sometimes.",
    mid: "Your thoughts travel in groups of about the same size. Talking is easy.",
  },
  alarm: {
    more: "{n} startles easily and hears danger loudly. Telling them to calm down does not work. Lower your voice, slow down, and warn before surprises.",
    less: "{n} barely flinches. It does not mean they do not care. If something scares you, say it in words: they may not have noticed it.",
    high: "You can set each other off. Agree on a pause word, and let whoever notices first use it.",
    low: "Not much rattles you two. Someone should still check the smoke alarm.",
    mid: "You jump at about the same things. Neither has to explain a fright.",
  },
  vivid: {
    more: "The world comes in at full volume for {n}. Joy is bigger, and so is noise. Offer quiet without making it a problem.",
    less: "{n} takes the world in softly. Your full volume can be a lot. Turn it down a notch and they come closer.",
    high: "Everything is intense for both of you. Wonderful at a concert. Plan the quiet day after.",
    low: "You both like it gentle. Protect that: the loud world will not do it for you.",
    mid: "The world is about as loud for {n} as for you. Same film, same volume.",
  },
  tide: {
    more: "{n}'s inner weather changes through the month. Same person, different season. Ask what the weather is today before a big talk.",
    less: "{n} runs one climate. Your seasons are real to you and invisible to them. Give a forecast: low week, not about you.",
    high: "Two weather systems. When both storms meet, postpone the decision. The sun comes back for each of you.",
    low: "Steady meets steady. You always know where the other one is.",
    mid: "Your inner weather swings about as much as {n}'s. You will read each other's sky.",
  },
  fall: {
    more: "A miss switches {n}'s lights off for a while. Do not fix it or cheer it away. Stay near and wait: they come back.",
    less: "{n} shrugs off a miss and moves on. When you go dark after one, say you need a while, so the shrug does not read as not caring.",
    high: "A bad day can take you both down together. Decide now who makes the tea when that happens.",
    low: "You both bounce back fast. Check now and then that the bounce is not skipping something that matters.",
    mid: "A miss lands about as hard on {n} as on you. You know what the other needs then.",
  },
};

export interface Meeting {
  alike: number; // 0..1, how close the eight dials are
  differ: { k: Trait; gap: number; text: string }[]; // biggest gap first
  match: { k: Trait; text: string }[];
}

export const GAP = 0.2; // closer than this on a dial counts as a match

export function compare(me: Profile, them: Profile, name: string): Meeting {
  const say = (s: string) => s.replace(/\{n\}/g, name);
  const differ: Meeting["differ"] = [], match: Meeting["match"] = [];
  let sum = 0;
  for (const k of TRAITS) {
    const gap = them[k] - me[k];
    sum += Math.abs(gap);
    if (Math.abs(gap) >= GAP) differ.push({ k, gap, text: say(gap > 0 ? TIPS[k].more : TIPS[k].less) });
    else {
      const v = (me[k] + them[k]) / 2;
      match.push({ k, text: say(v > 0.62 ? TIPS[k].high : v < 0.38 ? TIPS[k].low : TIPS[k].mid) });
    }
  }
  differ.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  return { alike: 1 - sum / TRAITS.length, differ, match };
}

// What happened when the two shared one field, in plain lines.
export function recapLines(r: { secs: number; beside: number; escaped: number; me: { lights: number; lures: number; hits: number }; them: { lights: number; lures: number; hits: number } }, name: string): string[] {
  const out: string[] = [];
  const pct = Math.round((100 * r.beside) / Math.max(r.secs, 1e-6));
  out.push(pct >= 45 ? `You stayed side by side ${pct}% of the time.` : pct >= 15 ? `You were side by side ${pct}% of the time, and each went your own way for the rest.` : `You mostly went separate ways: side by side only ${pct}% of the time.`);
  const n = r.me.lures + r.them.lures + r.escaped;
  if (n === 0) out.push("No lure came up between you.");
  else {
    const got = (k: number) => (k === 0 ? "none" : String(k));
    out.push(`${n} ${n === 1 ? "lure" : "lures"} came up. You took ${got(r.me.lures)}, ${name} took ${got(r.them.lures)}${r.escaped ? `, ${r.escaped} got away` : ""}.`);
  }
  out.push(`You gathered ${r.me.lights} lights, ${name} ${r.them.lights}.`);
  if (r.me.hits + r.them.hits === 0) out.push("Neither of you was hit by a dark shape.");
  else out.push(`Dark shapes hit you ${r.me.hits === 1 ? "once" : r.me.hits + " times"} and ${name} ${r.them.hits === 1 ? "once" : r.them.hits + " times"}.`);
  return out;
}
