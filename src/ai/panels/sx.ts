// Both Model S masks have the same scan order, with separate sills and a split hatch.
// The label points lie inside the corresponding islands on both masks.
const modelS = [
  ['front bumper', 'center', 512, 65],
  ['front fender', 'left', 204, 253],
  ['front fender', 'right', 819, 253],
  ['hood', 'center', 511, 233],
  ['sill', 'left', 93, 431],
  ['sill', 'right', 933, 435],
  ['roof-side rail', 'left', 386, 468],
  ['roof-side rail', 'right', 637, 468],
  ['front door', 'left', 174, 389],
  ['front door', 'right', 850, 391],
  ['side mirror', 'left', 312, 331],
  ['side mirror', 'right', 710, 331],
  ['rear door', 'left', 178, 546],
  ['rear door', 'right', 848, 549],
  ['rear quarter', 'left', 248, 744],
  ['rear quarter', 'right', 775, 744],
  ['rear lid', 'center', 511, 821],
  ['deck', 'center', 511, 890],
  ['rear bumper', 'center', 512, 969],
] as const

export const sxPanels = {
  'models-2021': modelS,
  'models-2025-plaid': modelS,
  // X has a continuous right roof rail (#5), but two left sections (#6 and #13).
  // The lower side graphics belong along the doors, clear of the rear quarters.
  'modelx-2021': [
    ['front bumper', 'center', 531, 63],
    ['hood', 'center', 511, 182],
    ['front fender', 'left', 261, 274],
    ['front fender', 'right', 757, 274],
    ['roof-side rail', 'right', 609, 489],
    ['roof-side rail', 'left', 397, 394],
    ['side mirror', 'left', 339, 291],
    ['side mirror', 'right', 683, 291],
    ['front door', 'left', 232, 406],
    ['front door', 'right', 791, 406],
    ['rear door', 'left', 233, 567],
    ['rear door', 'right', 790, 567],
    ['rear roof-side rail', 'left', 404, 635],
    ['rear quarter', 'right', 750, 740],
    ['rear quarter', 'left', 282, 741],
    ['rear lid', 'center', 511, 884],
    ['rear spoiler', 'center', 512, 835],
    ['deck', 'center', 512, 934],
    ['rear bumper', 'center', 511, 990],
  ],
} as const
