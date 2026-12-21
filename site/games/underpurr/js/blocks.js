// Block definitions. A block id is also its item id when it can be carried.
//   hardness : seconds to dig with bare paws (speed 1)
//   tier     : claw tier needed to dig it at all
//   solid    : blocks movement
//   platform : can be stood on from above, passed through from below (leaves)
//   climb    : 'wall' = the cat can cling to its side, 'trunk' = climb it from inside
//   drop     : item id dropped (default: itself), null = nothing
//   plant    : a small plant on the ground (tall grass, flowers, reeds): no item, gone when the
//              ground under it is dug, replaced by anything placed there
//   cover    : a cat in it is hidden: critters only notice it from close by

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, WATER: 5, LOG: 6, LEAVES: 7, PLANKS: 8,
  COBBLE: 9, COAL_ORE: 10, COPPER_ORE: 11, IRON_ORE: 12, POST: 13, KILN: 14, TORCH: 15,
  BED: 16, BEDROCK: 17, SNOW: 18, PINE: 19, TALL_GRASS: 20, FLOWERS: 21, REEDS: 22,
};

// Background wall layer ids (not diggable in the MVP).
export const W = { NONE: 0, DIRT: 1, STONE: 2 };

const def = (o) => ({ hardness: 0.5, tier: 0, solid: true, platform: false, climb: null, drop: undefined, sprite: null, light: 0, plant: false, cover: false, ...o });
const plant = (o) => def({ solid: false, hardness: 0.05, drop: null, plant: true, cover: true, ...o });

export const BLOCKS = [];
BLOCKS[B.AIR] = def({ name: 'Air', solid: false, hardness: 0, drop: null });
BLOCKS[B.GRASS] = def({ name: 'Grass', hardness: 0.55, climb: 'wall', drop: B.DIRT, sprite: 'grass' });
BLOCKS[B.DIRT] = def({ name: 'Dirt', hardness: 0.5, climb: 'wall', sprite: 'dirt' });
BLOCKS[B.STONE] = def({ name: 'Stone', hardness: 1.6, tier: 1, drop: B.COBBLE, sprite: 'stone' });
BLOCKS[B.SAND] = def({ name: 'Sand', hardness: 0.4, sprite: 'sand' });
BLOCKS[B.WATER] = def({ name: 'Water', solid: false, hardness: 0, drop: null, sprite: 'water' });
BLOCKS[B.LOG] = def({ name: 'Log', solid: false, hardness: 1.2, climb: 'trunk', sprite: 'log' });
BLOCKS[B.LEAVES] = def({ name: 'Leaves', solid: false, platform: true, hardness: 0.2, sprite: 'leaves' });
BLOCKS[B.PLANKS] = def({ name: 'Planks', hardness: 0.9, climb: 'wall', sprite: 'planks' });
BLOCKS[B.COBBLE] = def({ name: 'Cobblestone', hardness: 1.4, tier: 1, sprite: 'cobble' });
BLOCKS[B.COAL_ORE] = def({ name: 'Coal ore', hardness: 1.8, tier: 1, drop: 'coal', sprite: 'coalOre' });
BLOCKS[B.COPPER_ORE] = def({ name: 'Copper ore', hardness: 2.2, tier: 2, sprite: 'copperOre' });
BLOCKS[B.IRON_ORE] = def({ name: 'Iron ore', hardness: 2.8, tier: 3, sprite: 'ironOre' });
BLOCKS[B.POST] = def({ name: 'Scratching post', solid: false, hardness: 0.6, sprite: 'post', station: 'post' });
BLOCKS[B.KILN] = def({ name: 'Kiln', solid: false, hardness: 1.5, tier: 1, sprite: 'kiln', station: 'kiln' });
BLOCKS[B.TORCH] = def({ name: 'Torch', solid: false, hardness: 0.05, sprite: 'torch', light: 1 });
BLOCKS[B.BED] = def({ name: 'Cat bed', solid: false, hardness: 0.4, sprite: 'bed' });
BLOCKS[B.BEDROCK] = def({ name: 'Bedrock', hardness: Infinity, tier: 99, sprite: 'bedrock', drop: null });
BLOCKS[B.SNOW] = def({ name: 'Snow', hardness: 0.55, climb: 'wall', drop: B.DIRT, sprite: 'snow' });
BLOCKS[B.PINE] = def({ name: 'Pine needles', solid: false, platform: true, hardness: 0.2, drop: B.LEAVES, sprite: 'pine' });
BLOCKS[B.TALL_GRASS] = plant({ name: 'Tall grass', sprite: 'tallGrass' });
BLOCKS[B.FLOWERS] = plant({ name: 'Flowers', sprite: 'flowers' });
BLOCKS[B.REEDS] = plant({ name: 'Reeds', sprite: 'reeds' });

for (let i = 0; i < BLOCKS.length; i++) if (BLOCKS[i] && BLOCKS[i].drop === undefined) BLOCKS[i].drop = i;

export const isSolid = (id) => BLOCKS[id].solid;
// air, water or a plant: room to place a block, nothing to stand against
export const isOpen = (id) => id === B.AIR || id === B.WATER || BLOCKS[id].plant;
