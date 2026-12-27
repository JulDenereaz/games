// Everything that can be placed on a floor. No drawing here: sprites are in art.js.
//   w: cells · cost: $ · work: builder-seconds · where: 'any' or 'up' (not in basements)
//   spots: where people are inside [px, facing, pose]; as many visitors as there are spots
//   arrive: hours when they come · rate: chance of one every half second
//   stay: [min, max] seconds, or leave: the hours between which they go
//   pay: $ per person, payAt: 'in' (as they arrive) or 'out' (as they leave)
//   column: drag up or down to place one on each floor (elevator shafts)
export const ITEMS = {
  entrance: { name: 'Entrance', w: 6, cost: 0, work: 0, fixed: true },

  stairs: { name: 'Stairs', path: 'structure', w: 3, cost: 900, work: 8, where: 'any', text: 'Joins this floor to the one above.' },
  elevator: { name: 'Elevator', path: 'structure', w: 2, cost: 1400, work: 7, where: 'any', column: true, text: 'Drag up or down to run the shaft through several floors.' },

  single: { name: 'Single room', path: 'hotel', w: 3, cost: 3200, work: 12, where: 'up', text: 'A bed for one guest.',
    arrive: [16, 22], leave: [7, 10], rate: 0.06, pay: 850, payAt: 'out', spots: [[34, 1]] },
  double: { name: 'Double room', path: 'hotel', w: 5, cost: 5200, work: 18, where: 'up', text: 'Room for two, with a view.',
    arrive: [16, 22], leave: [7, 10], rate: 0.08, pay: 750, payAt: 'out', spots: [[64, -1], [42, 1]] },
  housekeeping: { name: 'Housekeeping', path: 'hotel', w: 3, cost: 2600, work: 10, where: 'any', text: 'Makes the beds of guests who leave, for less than outside cleaners.' },

  officeS: { name: 'Small office', path: 'office', w: 5, cost: 6000, work: 18, where: 'up', text: 'Desks for a small team.',
    arrive: [7.5, 11], leave: [16.5, 18.5], rate: 0.16, pay: 480, payAt: 'in', spots: [[7, 1, 'sit'], [36, 1, 'sit'], [60, 1]] },
  officeL: { name: 'Large office', path: 'office', w: 9, cost: 11500, work: 30, where: 'up', text: 'A whole company, with a meeting table.',
    arrive: [7.5, 11], leave: [16.5, 18.5], rate: 0.24, pay: 500, payAt: 'in', spots: [[7, 1, 'sit'], [33, 1, 'sit'], [59, 1, 'sit'], [90, 1, 'sit'], [134, -1, 'sit'], [80, -1]] },

  cafe: { name: 'Café', path: 'retail', w: 5, cost: 6500, work: 18, where: 'any', text: 'Coffee and cake.',
    arrive: [7, 19], stay: [9, 20], rate: 0.12, pay: 90, payAt: 'out', spots: [[46, 1, 'sit'], [70, -1, 'sit'], [40, -1]] },
  shop: { name: 'Shop', path: 'retail', w: 6, cost: 7500, work: 20, where: 'any', text: 'Clothes and gifts.',
    arrive: [9, 19], stay: [6, 15], rate: 0.12, pay: 90, payAt: 'out', spots: [[24, -1], [50, 1], [66, 1], [36, -1]] },
  restaurant: { name: 'Restaurant', path: 'retail', w: 9, cost: 14000, work: 32, where: 'any', text: 'Dinner with candles.',
    arrive: [11.5, 20.5], stay: [16, 32], rate: 0.16, pay: 170, payAt: 'out', spots: [[8, 1, 'sit'], [38, -1, 'sit'], [52, 1, 'sit'], [82, -1, 'sit'], [106, 1, 'stool'], [118, 1, 'stool'], [130, 1, 'stool']] },
};

export const PATHS = [
  { id: 'structure', name: 'Structure' },
  { id: 'hotel', name: 'Hotel' },
  { id: 'office', name: 'Office' },
  { id: 'retail', name: 'Retail' },
];
