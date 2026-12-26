// Everything that can be placed on a floor. No drawing here: sprites are in art.js.
//   w: cells · cost: $ · work: builder-seconds · where: 'any' or 'up' (not in basements)
//   column: drag up or down to place one on each floor (elevator shafts)
export const ITEMS = {
  entrance: { name: 'Entrance', w: 6, cost: 0, work: 0, fixed: true },

  stairs: { name: 'Stairs', path: 'structure', w: 3, cost: 900, work: 8, where: 'any', text: 'Joins this floor to the one above.' },
  elevator: { name: 'Elevator', path: 'structure', w: 2, cost: 1400, work: 7, where: 'any', column: true, text: 'Drag up or down to run the shaft through several floors.' },

  single: { name: 'Single room', path: 'hotel', w: 3, cost: 3200, work: 12, where: 'up', text: 'A bed for one guest.' },
  double: { name: 'Double room', path: 'hotel', w: 5, cost: 5200, work: 18, where: 'up', text: 'Room for two, with a view.' },
  housekeeping: { name: 'Housekeeping', path: 'hotel', w: 3, cost: 2600, work: 10, where: 'any', text: 'Linen and cleaning carts.' },

  officeS: { name: 'Small office', path: 'office', w: 5, cost: 6000, work: 18, where: 'up', text: 'Desks for a small team.' },
  officeL: { name: 'Large office', path: 'office', w: 9, cost: 11500, work: 30, where: 'up', text: 'A whole company, with a meeting table.' },

  cafe: { name: 'Café', path: 'retail', w: 5, cost: 6500, work: 18, where: 'any', text: 'Coffee and cake.' },
  shop: { name: 'Shop', path: 'retail', w: 6, cost: 7500, work: 20, where: 'any', text: 'Clothes and gifts.' },
  restaurant: { name: 'Restaurant', path: 'retail', w: 9, cost: 14000, work: 32, where: 'any', text: 'Dinner with candles.' },
};

export const PATHS = [
  { id: 'structure', name: 'Structure' },
  { id: 'hotel', name: 'Hotel' },
  { id: 'office', name: 'Office' },
  { id: 'retail', name: 'Retail' },
];
