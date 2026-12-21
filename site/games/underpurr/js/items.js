import { B, BLOCKS } from './blocks.js';

// Items: every block id is an item (placeable). Other items use string ids.
//   claw : { tier, speed } — the best claws carried are worn automatically
//   food : hunger restored (half fish-bones)
export const ITEMS = {
  stick: { name: 'Stick', sprite: 'stick' },
  coal: { name: 'Coal', sprite: 'coal' },
  copperIngot: { name: 'Copper ingot', sprite: 'copperIngot' },
  ironIngot: { name: 'Iron ingot', sprite: 'ironIngot' },
  twigClaws: { name: 'Twig claws', sprite: 'twigClaws', claw: { tier: 1, speed: 1.5 }, stack: 1 },
  stoneClaws: { name: 'Stone claws', sprite: 'stoneClaws', claw: { tier: 2, speed: 2.2 }, stack: 1 },
  copperClaws: { name: 'Copper claws', sprite: 'copperClaws', claw: { tier: 3, speed: 3.2 }, stack: 1 },
  ironClaws: { name: 'Iron claws', sprite: 'ironClaws', claw: { tier: 4, speed: 4.5 }, stack: 1 },
  mouse: { name: 'Mouse', sprite: 'mouseItem', food: 6 },
  fish: { name: 'Fish', sprite: 'fishItem', food: 8 },
  bird: { name: 'Bird', sprite: 'birdItem', food: 7 },
};

const PLACEABLE = new Set([B.DIRT, B.STONE, B.SAND, B.LOG, B.LEAVES, B.PLANKS, B.COBBLE,
  B.COAL_ORE, B.COPPER_ORE, B.IRON_ORE, B.POST, B.KILN, B.TORCH, B.BED]);

export function item(id) {
  if (typeof id === 'number') {
    const b = BLOCKS[id];
    return { name: b.name, sprite: b.sprite, place: PLACEABLE.has(id) ? id : null, stack: 99 };
  }
  const it = ITEMS[id];
  return { place: null, stack: 99, ...it };
}

// Recipes. `at` = station needed nearby (null = paws only).
export const RECIPES = [
  { out: [B.PLANKS, 4], in: [[B.LOG, 1]], at: null },
  { out: ['stick', 4], in: [[B.PLANKS, 2]], at: null },
  { out: [B.POST, 1], in: [[B.PLANKS, 4]], at: null },
  { out: [B.TORCH, 4], in: [['coal', 1], ['stick', 1]], at: null },
  { out: ['twigClaws', 1], in: [['stick', 4], [B.LEAVES, 2]], at: 'post' },
  { out: ['stoneClaws', 1], in: [[B.COBBLE, 4], ['stick', 2]], at: 'post' },
  { out: [B.KILN, 1], in: [[B.COBBLE, 8]], at: 'post' },
  { out: [B.BED, 1], in: [[B.PLANKS, 3], [B.LEAVES, 4]], at: 'post' },
  { out: ['copperIngot', 1], in: [[B.COPPER_ORE, 1], ['coal', 1]], at: 'kiln' },
  { out: ['ironIngot', 1], in: [[B.IRON_ORE, 1], ['coal', 1]], at: 'kiln' },
  { out: ['copperClaws', 1], in: [['copperIngot', 4], ['stick', 2]], at: 'post' },
  { out: ['ironClaws', 1], in: [['ironIngot', 4], ['stick', 2]], at: 'post' },
];

export const STATION_NAMES = { post: 'Scratching post', kiln: 'Kiln' };
