import { templates } from '../templates'
import { numbers, panelDefinitions, panelPairs } from './panels'

function describe(id: string) {
  const model = templates.find((item) => item.id === id)
  if (!model) return 'Unknown vehicle. Infer parts from IMAGE 1, never assume the target layout.'
  const orientation =
    id === 'cybertruck'
      ? 'Nose LEFT. Upper side = vehicle right, lower side = vehicle left. Front to rear runs left to right.'
      : 'Nose UP. Vehicle left on left, right on right. Front to rear runs top to bottom.'
  return model.name + ' ' + model.variant + ' (' + id + '). ' + orientation
}

export function panelCorrespondence(sourceId: string, targetId: string) {
  return panelPairs(sourceId, targetId).map(({ name, from, to }) => {
    if (!from.length) return 'Target panel ' + numbers(to) + ' ' + name + ': base paint only, no source part.'
    if (!to.length)
      return 'Source panel ' + numbers(from) + ' ' + name + ': no paintable target. Omit, do not relocate.'
    return 'source panel ' + numbers(from) + ' → target panel ' + numbers(to) + ' (' + name + ')'
  })
}

// On a split hatch the lower strip belongs to the deck. On a one-piece
// hatch it stays inside the lid, even when a bumper sits immediately below.
function rearEdge(model: string) {
  const panels = panelDefinitions(model)
  return (panels.find((p) => p.part === 'deck') ?? panels.find((p) => p.part === 'rear lid'))?.label
}

export function transferPrompt(sourceId: string, targetId: string, notes: string): string {
  if (!templates.some((model) => model.id === targetId)) throw Error('请选择目标车型')
  const mapping = panelCorrespondence(sourceId, targetId)
  const truck = mapping.length && (sourceId === 'cybertruck' || targetId === 'cybertruck')
  return [
    '只换车型，不改车贴内容。按物理车身部件逐项迁移，禁止将整张原图直接套在新蒙版上。保留颜色、文字、编号、标志、渐变、线条、方向及相对位置。',
    'Return ONE flat square PNG matching the target UV mask aspect ratio. IMAGE 1 supplies all artwork. IMAGE 2 is the target UV mask. Paint only its white islands at their exact contours. Black gaps stay transparent. No perspective, car render, labels or added branding.',
    'Source vehicle: ' + describe(sourceId),
    'Target vehicle: ' + describe(targetId),
    mapping.length &&
      'IMAGE 3 is a guide only. Read left to right, matching physical roles by the following IDs. Never print guide numbers, labels or colors. A repeated ID means a shared island. Split or join ONLY the named subregion, never duplicate the whole graphic.',
    ...mapping,
    mapping.length &&
      'Treat every numbered source-to-target pair as an exclusive assignment. Inspect source islands separately and move each island only to its listed target island. Do not assign artwork by similar page position, nearest island, visual row, or neighboring shape. A front-door design stays on a front door, and a rear-door design stays on the same-side rear door even if another target island is closer in UV space.',
    mapping.length &&
      'The suffix s marks a narrow sill extension. Only map a sill to a matching sill. If absent on the source, use base paint there. Keep lower door stripes, lettering and numbers on their corresponding doors.',
    mapping.length &&
      `Keep the bottom edge of the tailgate on source panel ${rearEdge(sourceId)} entirely inside target panel ${rearEdge(targetId)}. Fit any band, number or lettering there above the cut line, clear of gaps and the rear bumper. Preserve the upper/lower lid seam, pillar sides, spoiler lip and diffuser position. Split a continuous bumper at its center when needed.`,
    truck &&
      'Cybertruck: 1a–1e and 5a–5e are zones within continuous sides, not separate cutouts. In each side a=fender, b=front door, c=rear door, d=rear quarter, e=roof rail. Rotate artwork for the nose direction without mirroring. Use the normalized square guide, preserve the final 4:3 proportions.',
    targetId === 'cybertruck' &&
      'The editor compresses the square vertically to 1024x768 on export. Compensate vertically by 4/3 for this target only. Do not add letterboxing.',
    'Never place door graphics on a fender, quarter, rail, hood or bumper. Keep front and rear doors distinct. For artwork spanning doors, reconstruct the continuous side first, align both halves at the new seam at the same physical height, then split. Preserve exact lettering as artwork. Never mirror, rewrite, redesign, duplicate or invent details.',
    notes.trim() ? 'Additional user instructions: ' + notes.trim() : '',
  ]
    .filter(Boolean)
    .join('\n')
}
