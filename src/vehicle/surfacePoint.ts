// One continuous drawing surface. X increases from the driver's sill over
// the hood to the opposite sill. Y runs from the front lip to the rear lip.
// Use position only: adjacent panels can have very different UVs and normals.
function smooth(t: number) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

export function upright(x: number, y: number) {
  if (Math.abs(x - 512) > 206 && Math.abs(y - 512) < 381) return x < 512 ? 90 : -90
  return y < 512 ? 180 : 0
}

export function surfacePoint(model: string, x: number, y: number, z: number): [number, number] {
  const truck = model === 'cybertruck'
  // Normalize the ellipsoid to the long axis of the sedan reference mesh.
  if (truck) {
    x *= 2.36 / 2.841
    y = (y - 0.41) * 0.78 + 0.13
    z *= 0.91
  }
  const side = smooth((Math.abs(z) - 0.45) / 0.41)
  const end = smooth((Math.abs(x) - 1.48) / 0.76)
  // Unroll the sides by height. At the nose and tail transfer that height
  // to the longitudinal axis, retaining width across the face of each bumper.
  // Project the door belt at constant lateral depth. The inset edges and
  // creases of a stamped door otherwise bend straight type at every seam.
  const belt = smooth((Math.abs(z) - 0.5) / 0.19) * (1 - end)
  const flank = Math.sign(z) * (214 + (1.12 - y) * 184)
  const shell = 238 * z + Math.sign(z) * side * (1 - 0.74 * end) * (1.12 - y) * 210
  const across = shell * (1 - belt) + flank * belt
  const along = 181 * x + Math.sign(x) * end * ((x > 0 ? 0.69 : 0.82) - y) * 132
  const bound = (v: number) => Math.max(0.5, Math.min(1023.5, v))
  return [bound(512 + across), bound(512 - along)]
}
