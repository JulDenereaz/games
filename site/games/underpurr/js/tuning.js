// Every gameplay number lives here so movement and survival can be tuned in one place.
// Units: pixels (1 tile = 16 px), seconds, pixels per second.
export const TS = 16;               // tile size
export const CHUNK_W = 32;          // tiles per chunk (horizontally)
export const WORLD_H = 256;         // tiles, top to bottom
export const WATER_Y = 97;          // valleys below this row fill with still water
export const REACH = 3.5 * TS;

// Biomes: wide stretches of land picked by two slow noises, cold and wet (0..1), over `scale`
// tiles. Snowy hills where it is cold; otherwise a marsh where it is wet, a meadow where it is
// dry and a forest in between. `blend`: how wide the change from one to the next is (in noise).
// The parallax backdrop moves only with the camera: its layers sit where they would if the ground
// were at `groundRow`, and the further the camera gets from that height the less they move
// (they ease out over about `range` px, so they never leave the screen on high hills or deep down).
export const BACKDROP = {
  groundRow: 86,                    // the usual surface height (tile row)
  range: 10 * TS,
};

export const BIOMES = {
  scale: 320,
  snowBelow: 0.26,                  // cold under this: snowy hills
  marshAbove: 0.72,                 // wet over this: marsh
  meadowBelow: 0.4,                 // wet under this: meadow
  blend: 0.05,
}      // how far the cat's paws reach (from its centre)

export const CAT = {
  w: 14, h: 10,                     // hitbox
  // ground
  walk: 72,                         // speed when a direction is first held
  trot: 138,                        // speed after holding a direction for trotAfter
  trotAfter: 0.4,
  stepHop: 0.2,                     // eased step up when paddling out of water / pulling up a wall (seconds)…
  stepArc: 3,                       // …its arc over the edge (px)
  stepSlow: 0.6,                    // speed kept after a paddle step
  // walking into a 1-block ledge: step right up to the edge, front paws onto it, then pull the
  // back legs up after them, and carry on
  hopCrouch: 0.05,                  // wind-up (seconds), only when starting from (almost) standing
  hopAir: 0.3,                      // the whole scramble (at most; quicker when running)
  hopAirMin: 0.2,
  hopAheadMax: 5,                   // start this close to the edge at most (px)
  hopLand: 0,                       // pause on landing (0: runs straight on)
  hopReach: 0.45,                   // share of the scramble spent rearing up, front paws onto the edge…
  hopReachRise: 5,                  // …lifting the body only this much (px); the back legs do the rest
  hopApex: 0,                       // px above the ledge top at the highest point (0: no bump)
  hopForward: 11,                   // px moved onto the ledge
  hopKeep: 1,                       // share of the speed picked up again after it
  run: 210,                         // holding Shift
  runAccel: 700,
  accel: 520,                       // speeding up
  decel: 900,                       // slowing down with no key held
  turn: 1500,                       // slowing down when reversing (gives the skid)
  // air
  gravity: 1350,
  fallGravity: 1.25,                // gravity multiplier while falling (snappier arcs)
  jumpCutGravity: 2.6,              // gravity multiplier while rising with jump released
  maxFall: 560,
  jumpV: 380,                       // ≈ 3.3 tiles high when held
  airAccel: 650,
  airDrag: 260,
  coyote: 0.10,                     // can still jump this long after leaving a ledge
  jumpBuffer: 0.12,                 // a jump pressed this long before landing still happens
  // pounce
  chargeMax: 0.6,
  pounceMin: 200,
  pounceMax: 500,
  pounceArc: 6,                     // the leap's arc peaks this many pixels above the higher end…
  pounceArcPerPx: 0.1,              // …plus this much per pixel of horizontal distance
  pounceSearchDown: 4,              // cursor over empty space: land on the ground up to this many blocks below
  pounceAirControl: 0.2,
  pounceLandKeep: 0.25,              // share of speed kept when landing from a pounce
  rollTime: 0.42,                   // happy roll after catching something with a pounce
  pounceGrace: 0.2,                 // can still pin a critter this long after landing
  // paw swipe (left click)
  swipeEvery: 0.35,                 // seconds between swipes while the button is held
  swipeReach: 13,                   // paw point distance from the cat's centre
  swipeRadius: 10,                  // how big the swipe's hit circle is
  swipeShow: 0.22,                  // swipe animation length
  // walls and trees
  climbable: true,
  slide: 22,                        // slow slide while clinging
  slideTired: 80,                   // slide when out of stamina
  slideFast: 150,                   // holding down
  climbSpeed: 58,
  stamina: 1.8,                     // seconds of climbing up a wall
  wallJumpX: 175,
  wallJumpY: 330,
  wallJumpLock: 0.16,               // ignore steering this long after a wall jump
  trunkSpeed: 62,                   // climbing tree trunks (no stamina: cats love trees)
  // water (cats don't love water)
  swimMax: 60,
  swimUp: 110,
  waterGravity: 0.3,
  floatDepth: 3,                    // the cat floats with its middle this far under the surface (px)…
  floatSpring: 6,                   // …easing there smoothly (per second)
  floatSink: 12,                    // …sinking back down at most this fast
  waterEntryKeep: 0.7,              // a leap into water keeps this share of its speed through the splash…
  waterDragX: 5,                    // …then glides on, losing this share of its extra speed per second…
  waterDragY: 6,                    // …and dives a little way before floating back up
  swimAccel: 300,
  // wet fur after a swim (or a splash): dries over dryTime; a wet cat is a bit slower and hungrier
  dryTime: 40,
  wetSlow: 0.15,                    // up to 15 % slower when soaked
  shakeAfter: 0.45,                 // standing still this long while soaked: shake it off…
  shakeTime: 0.8,
  shakeKeep: 0.3,                   // …keeping this much of the wetness
  // landing
  safeFall: 10,                     // tiles of fall with no damage: cats land on their feet
  fallDamagePerTile: 0.8,           // half-hearts per tile above safeFall
  landSquash: 0.12,
};

export const SURVIVAL = {
  maxHp: 18,                        // half-hearts (9 hearts, nine lives)
  maxHunger: 20,                    // half fish-bones (10 icons)
  hungerPerSec: 20 / 480,           // empties in 8 minutes when resting
  activeMul: { run: 2.4, trot: 1.7, climb: 2.2, swim: 2, dig: 1.4 },
  wetMul: 1.4,                      // hunger goes this much faster while soaked (cold and soggy)
  coldMul: 1.35,                    // …and this much faster out in the snow (not underground or by a torch)
  pounceCost: 0.25,
  swipeCost: 0.04,
  starveEvery: 4,                   // lose half a heart this often when hunger is 0
  regenAt: 16,                      // heal when hunger is at least this
  regenEvery: 5,
  sleepRegenEvery: 1.5,             // much faster while sleeping in a bed
  regenCost: 0.6,
  respawnHunger: 10,
};

export const CRITTERS = {
  maxMice: 6, maxFish: 5,
  spawnEvery: 2.5,
  mouseWalk: 34, mouseFlee: 105,
  noticeDist: 5 * TS,               // notices a cat moving normally
  noticeStalk: 1.8 * TS,            // notices a crouching (stalking) cat
  reaction: 0.3,                    // seconds before a mouse that noticed the cat runs
  // a cat in tall grass, flowers or reeds is hidden: noticed only this close when it creeps or
  // keeps still, at noticeStalk when it walks, and at this share of noticeDist when it runs
  noticeHidden: 0.8 * TS,
  hiddenRunMul: 0.6,
  despawnDist: 70 * TS,
  fishSpeed: 26,
};

// Birds: pecking on the ground, perched on tree tops, or flying over. Warier than mice: they
// notice a cat further off and take off quicker, so stalk them through the tall grass.
export const BIRDS = {
  max: 4,                           // per cat
  share: 0.45,                      // share of spawn attempts that try for a bird
  noticeDist: 6.5 * TS,
  noticeStalk: 2.2 * TS,
  reaction: 0.18,
  hop: 42, hopUp: 95,               // a hop along the ground (px/s)
  fly: 62,                          // cruising speed…
  flee: 120,                        // …and taking off in a fright, climbing at `climb`
  climb: 95,
  altitude: [5, 10],                // tiles above the ground when cruising
  landEvery: 4,                     // a flying bird looks for somewhere to land about this often (s)
};

export const DIG = {
  // claw tiers: 0 bare paws, then each claw gear item gives a tier and a speed
  bare: { tier: 0, speed: 1 },
};

export const AUTOSAVE_EVERY = 30;

// Touch screens (see touch.js)
export const TOUCH = {
  stickR: 48,                       // radius of the stick's ring (screen px, like #stick in style.css)
  dead: 0.25,                       // no movement within this part of the ring
  runAt: 1.2,                       // pushed this far past the ring: run
  sideways: 0.38, upright: 0.55,    // how much of a push must be sideways / up or down to count
  leapAhead: 3 * TS,                // the Pounce button aims this far ahead of the cat…
  leapDrag: 2,                      // …plus this many world px per screen px the thumb drags
  nearCritter: 14,                  // a touch this close to a critter swipes instead of placing a block
  slotSize: 30,                     // hotbar slots are at least about this big (screen px)…
  minView: 230,                     // …as long as this many world px still fit across
};

// Q: interact with things nearby
export const INTERACT = {
  reach: 2 * TS,                    // how close the cat must be (centre to centre)
  scratchTime: 1.6,
  eatTime: 1.3,                     // a meal: head down, chomp chomp (seconds)                 // seconds of scratching the post
  sharpTime: 60,                    // sharpened claws last this long…
  sharpBonus: 1.3,                  // …and dig this much faster
  sleepClock: 12,
  nuzzleTime: 1.8,                  // Q next to a friend's cat: a nuzzle (seconds)
  nuzzleReach: 2.2 * TS,            // how close the friend must be
  nuzzleGap: 13,                    // the two cats' centres while nuzzling (px)                   // at night, time runs this many times faster while asleep
};

// One full day (sunrise → day → dusk → night → dawn), in seconds. Short for now.
export const DAY_LENGTH = 180;
export const LIGHT = {
  nightDark: 0.72,                  // how dark the surface gets at full night
  depthDark: 0.62,                  // how dark it gets deep underground
  torchRadius: 76,                  // pixels of light around a torch
  catSight: 46,                     // cats see a little in the dark
};

// Shadows from the sun and the moon (see shadows.js)
export const SHADOW = {
  sun: 0.45,                        // darkness of a full shadow by day
  moon: 0.3,                        // … and by moonlight (on top of the night)
  fadeIn: 0.35,                     // shadows grow from nothing as the sun rises to this height (0..1)
  lowest: 0.3,                      // the light never comes in flatter than this (radians), so
                                    //   evening shadows stay a few trees long
  depth: 20,                        // px of ground the light gets through
  skin: 4, skinFade: 10,            // px: a shadow on the ground shows this deep, then fades out
  reach: 26 * TS,                   // a shadow fades out over about this distance from its caster
  leaves: 0.24, pine: 0.32, log: 0.7, water: 0.04,   // how much light these stop, per px, next to ground
  cell: 2,                          // shadow detail in px
};

// Multiplayer (see multiplayer.js)
export const NET = {
  catRate: 20,                      // own cat updates sent per second
  worldRate: 10,                    // host: critters, items on the ground and the clock, per second
  interpDelay: 0.12,                // other cats are drawn this far in the past, to move smoothly
  guestSaveEvery: 10,               // guests send their cat to the host for saving (seconds)
};
