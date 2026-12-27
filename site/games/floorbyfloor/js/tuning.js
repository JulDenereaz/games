// Every number of the game. Lengths are in cells (16 px) and floors (40 px), times in seconds
// at normal speed, money in dollars.
export const CELL = 16;            // px, width of one grid cell
export const FLOOR_H = 40;         // px, height of one floor
export const LOT_W = 40;           // cells: how wide the building may get
export const MAX_LEVEL = 60;
export const MIN_LEVEL = -6;
export const METRES = 4;           // height of one floor, for the counter

export const STEP = 1 / 30;        // the simulation always advances by this much
export const DAY_LENGTH = 240;
export const START_HOUR = 8;
export const SPEEDS = [0, 1, 2, 4];

export const START = { cash: 60000, builders: 2, ground: [12, 28], entrance: 17 };

export const FLOOR = {
  minWidth: 4,
  cost: 220, costPerLevel: 0.04,          // per cell; each level up adds 4%
  digCost: 380, digCostPerLevel: 0.25,    // basements
  work: 2.2, workPerLevel: 0.02,          // builder-seconds per cell
  digWork: 3.2,
  stages: [0.3, 0.2, 0.28, 0.22],         // share of the work: frame, slab, walls, windows
  crew: 4,
};

export const BUILD = {
  itemCrew: 2,
  crewRate: [0, 1, 1.8, 2.5, 3.1],        // n builders together work this fast
  refund: 0.75,                           // of the unfinished part, once work has started
  walk: 4.5,                              // cells per second
  reach: 1.2,                             // a builder this close to the spot can work
  spacing: 0.9,                           // between builders on one job
  swing: 0.42,                            // seconds between hammer blows
  hire: 1500, maxBuilders: 12,
  milestoneEvery: 5, milestoneBonus: 5000,
};

export const HOIST = { speed: 3.2, dwell: 0.35, capacity: 4, gap: 1.5, slide: 6 };

export const PEOPLE = {
  max: 600,
  walk: 3.2,                              // cells per second
  stairs: 3,                              // seconds per floor on foot
  maxStairs: 4,                           // floors they accept on foot in one go
  street: 16,                             // cells from the building where they come into view
  arriveEvery: 0.5,                       // seconds between chances for a room to get a visitor
  patience: 26,                           // seconds in front of an elevator before giving up
  retry: 2, lost: 30,                     // no way out: try again every …, gone after …
  queueGap: 0.42,                         // cells between people waiting
  looks: 14,
};
// How people weigh a route, in seconds.
export const ROUTE = { stairs: 4, tired: 2, lift: 9, liftFloor: 0.4 };

export const LIFT = { speed: 3.2, dwell: 0.45, board: 0.08, capacity: 8, maxCars: 4, carCost: 4000 };

// Money by the day. Midnight takes the wages, the upkeep and the loan payments.
export const WAGE = 250;                  // per builder
export const UPKEEP = { cell: 5, item: 0.02, car: 60 };   // per floor cell, share of a room's price, per elevator car
export const HOTEL = { bedsPerHousekeeping: 8, outsideCleaning: 180 };    // beds a day; or dollars a bed
export const LOANS = {                    // rate: interest per day on what is left
  small: { name: 'Small loan', amount: 20000, days: 10, rate: 0.015 },
  medium: { name: 'Business loan', amount: 50000, days: 20, rate: 0.012 },
  large: { name: 'Skyscraper loan', amount: 150000, days: 30, rate: 0.01 },
};
export const CREDIT = { base: 50000, share: 0.5, fee: 0.02 };   // the limit: base + share of the building's value
export const BANKRUPT_NIGHTS = 3;         // midnights in a row below zero
export const MONTH = 30;                  // days, in the graphs
export const HISTORY_DAYS = 360;

export const SAVE_EVERY = 10;             // real seconds

export const VIEW = {
  minScale: 1, maxScale: 6, cellsAcross: 40,
  panSpeed: 420,                          // px per second with the keys (world px)
  marginX: 26, marginUp: 6, marginDown: 4,  // how far the camera may leave the building
  follow: 7,
};

export const FX = { lightEvery: 0.07, flash: 0.35, bump: 3, bumpTime: 0.3, maxParticles: 500 };
