// Both Highland masks have the same scan order. On islands 7 and 8 the
// segment above y=730 is the sill (see highlandUV.ts). Islands 15 and 16
// are the upper and lower portions of the rear lid, respectively.
const panels = [
  ['front bumper', 'center', 512, 82],
  ['front fender', 'right', 876, 247],
  ['front fender', 'left', 154, 248],
  ['hood', 'center', 507, 263],
  ['roof-side rail', 'left', 269, 588],
  ['roof-side rail', 'right', 762, 586],
  ['rear quarter', 'left', 194, 858],
  ['rear quarter', 'right', 834, 858],
  ['front door', 'left', 161, 453],
  ['front door', 'right', 867, 445],
  ['side mirror', 'left', 351, 440],
  ['side mirror', 'right', 667, 440],
  ['rear door', 'left', 160, 627],
  ['rear door', 'right', 867, 627],
  ['rear lid', 'center', 513, 709],
  ['deck', 'center', 512, 810],
  ['rear bumper', 'center', 512, 922],
] as const

export const highlandPanels = {
  'model3-2024-base': panels,
  'model3-2024-performance': panels,
} as const
