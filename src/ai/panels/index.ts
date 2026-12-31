import { classicPanels } from './classic'
import { highlandPanels } from './highland'
import { sxPanels } from './sx'
import { yPanels } from './y'

type Side = 'left' | 'right' | 'center'
type Entry = readonly [string, Side, number, number]
const masks: Record<string, readonly Entry[]> = {
  ...classicPanels,
  ...highlandPanels,
  ...sxPanels,
  ...yPanels,
  cybertruck: [
    ['body side', 'right', 336, 110],
    ['front bumper', 'center', 55, 512],
    ['hood', 'center', 192, 512],
    ['rear lid', 'center', 968, 512],
    ['body side', 'left', 336, 914],
  ],
}

export type Panel = {
  part: string
  side: Side
  island: number
  label: string
  x: number
  y: number
}

// UV landmarks in truckUV.ts, in the square editor frame. This partition is
// solely for the reference map. Export and layer splitting retain five islands.
const truckSide = [
  ['front fender', 153, 171],
  ['front door', 331, 109],
  ['rear door', 536, 117],
  ['rear quarter', 831, 201],
  ['roof-side rail', 395, 330],
] as const

export function sectionIndex(model: string, island: number, x: number, y: number) {
  if (model === 'cybertruck' && (island === 1 || island === 5)) {
    const v = island === 1 ? y : 1023 - y
    if (x >= 100 && x < 637 && v > 188 + 0.078 * x) return 4
    return x < 226 ? 0 : x < 441 ? 1 : x < 637 ? 2 : 3
  }
  if (model === 'model3' && (island === 9 || island === 10) && y < 780) return 1
  if (model.startsWith('model3-2024-') && (island === 7 || island === 8) && y < 730) return 1
  return 0
}

export function panelDefinitions(model: string): Panel[] {
  if (!Object.hasOwn(masks, model)) return []
  return masks[model].flatMap(([part, side, x, y], index): Panel[] => {
    const island = index + 1
    const label = String(island)
    if (part === 'body side') {
      return truckSide.map(([name, u, v], i) => ({
        part: name,
        side,
        island,
        label: label + 'abcde'[i],
        x: u,
        y: side === 'right' ? v : 1023 - v,
      }))
    }
    const sections = [{ part, side, island, label, x, y }]
    if (part === 'rear quarter' && model.startsWith('model3')) {
      sections.push({ part: 'sill', side, island, label: label + 's', x: side === 'left' ? 47 : 980, y: 515 })
    }
    return sections
  })
}

// Split a physical role only when one of the two masks needs the distinction.
// For instance the left/rear section of a continuous rail belongs only to the
// left/rear piece on Model X. Never borrow a nearby island on the opposite side.
export function panelPairs(source: string, target: string) {
  const from = panelDefinitions(source)
  const to = panelDefinitions(target)
  if (!from.length || !to.length) return []
  const all = [...from, ...to]
  const splitBumper = all.some((p) => p.part === 'rear bumper' && p.side !== 'center')
  const roles = new Map<string, { part: string; side: Side }>()
  for (const { part, side } of all) {
    const sides: Side[] = part === 'rear bumper' && splitBumper ? ['left', 'right'] : [side]
    for (const s of sides) roles.set(s + ' ' + part, { part, side: s })
  }
  return [...roles.values()].map(({ part, side }) => {
    function resolve(panels: Panel[], id: string) {
      const find = (name: string, s = side) => panels.filter((p) => p.part === name && p.side === s)
      const direct = find(part)
      if (direct.length) return direct
      switch (part) {
        // A door is never a valid substitute for a sill. Some templates have
        // a separately paintable rocker region, while others do not. Mapping
        // an entire door island here caused door lettering to be sent to the
        // Model 3 Classic rear-quarter sill extension. Keep it unmapped until
        // both templates define the exact physical subregion.
        case 'sill':
          return []
        case 'rear roof-side rail':
          return find('roof-side rail')
        case 'rear bumper':
          return find('rear bumper', 'center')
        case 'rear diffuser': {
          const half = find('rear bumper')
          return half.length ? half : find('rear bumper', 'center')
        }
        case 'rear pillar':
        case 'rear spoiler':
          return id === 'cybertruck' ? [] : find('rear lid', 'center')
        case 'deck':
          return find('rear lid', 'center')
        default:
          return []
      }
    }
    const splitRail = part === 'roof-side rail' && roles.has(side + ' rear roof-side rail')
    const name = describePart(splitRail ? 'front roof-side rail' : part, side)
    return { part, side, name, from: resolve(from, source), to: resolve(to, target) }
  })
}

function describePart(part: string, side: Side) {
  const label = part === 'deck' ? 'lower rear lid' : part === 'rear lid' ? 'rear lid / tailgate' : part
  return side === 'center' ? label : side + ' ' + label
}

export const numbers = (panels: Panel[]) => panels.map((p) => p.label).join('+') || '—'
