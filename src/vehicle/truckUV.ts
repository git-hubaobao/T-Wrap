import type * as T from 'three'

// Coordinates on the 1024-square editing surface. V already includes the
// 4/3 height compensation. The PNG exporter reduces it to 768 pixels once.
type Stops = readonly (readonly [number, number])[]
function sample(stops: Stops, value: number) {
  if (value <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    const [x, y] = stops[i]
    if (value > x) continue
    const [x0, y0] = stops[i - 1]
    return y0 + ((value - x0) * (y - y0)) / (x - x0)
  }
  return stops[stops.length - 1][1]
}

// Tie both sides to the same wheel openings, door seams and roof apex.
const length: Stops = [
  [-2.8, 1015], [-2.265, 915], [-2.006, 876], [-1.329, 748],
  [-1.025, 678], [-0.8, 641], [-0.678, 637], [0.21, 441], [0.45, 396],
  [1.326, 226], [1.63, 160], [2.28, 55], [2.52, 4],
]
const arch: Stops = [
  [4, 68], [16, 69], [52, 146], [164, 148], [183, 119], [215, 45],
  [222, 6], [237, 3], [679, 3], [695, 52], [748, 150], [873, 154], [914, 69], [1012, 80],
]
const roof: Stops = [[6, 165], [100, 210], [245, 277], [396, 338], [633, 304], [1010, 228]]
const hoodLip: Stops = [[0, 128.5], [0.19, 133], [0.37, 141], [0.58, 181]]
const hoodCowl: Stops = [[0, 244], [0.28, 248], [0.56, 260]]

export function truckUV(
  uv: T.BufferAttribute | T.InterleavedBufferAttribute,
  j: number,
  part: number,
  across: number,
  h: number,
  x: number,
) {
  const side = Math.abs(across)
  let u: number, v: number
  if (part === 1) {
    u = sample(length, x)
    const top = sample(roof, u)
    const window = 184.5 + 0.073 * u
    v = Math.min(top, Math.max(sample(arch, u), 2 + (h - 0.412) * 247))
    if (u > 86 && u < 634) {
      v = v > (top + window - 12) / 2 ? Math.max(v, top - 11) : Math.min(v, window)
    }
    if (across > 0) v = 1024 - v
  } else if (part === 2) {
    // The front face and hood share a lateral axis, including the centre stripe.
    u = Math.max(sample(hoodLip, side), Math.min(sample(hoodCowl, side), 128.5 + (2.785 - x) * 189))
    v = 512 + across * 392
  } else if (part === 3) {
    u = Math.max(27.5, Math.min(83 + 14 * side * side, 27.5 + (h - 0.681) * 201))
    v = 512 + across * 392
  } else {
    u = Math.max(920.5, Math.min(1015.5, 920.5 + (1.2 - h) * 193))
    v = 512 + across * 389
  }
  uv.setXY(j, u / 1024, v / 1024)
}
