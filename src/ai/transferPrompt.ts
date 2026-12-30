import { templates } from '../templates'

// Approximate bounds of the white islands in public/templates, in 1024-square UV space.
const landmarks: Record<string, string> = {
  modely:
    'Classic Y: front doors at y283–546, rear doors at y534–768. The outer edges of these door islands include the sill strips. Rear quarters are separate below the doors. Hood y151–392, hatch y632–940.',
  model3:
    'Classic 3: 16 islands. Front bumper y25–165, hood centered at x512 y175–398, hatch y684–896, rear bumper y879–1017. Left/right front doors x74–211 / x815–955 at y376–611, rear doors x69–216 / x813–959 at y606–830. The narrow outermost strips beside the doors are the sills and connect to the rear quarters. The curved strips INBOARD of the doors are roof rails.',
}

function describe(id: string) {
  const model = templates.find((item) => item.id === id)
  if (!model) return 'Unknown source vehicle. Infer the panels and orientation from image 1.'
  const orientation =
    id === 'cybertruck'
      ? 'Nose points left. Vehicle left side is below, right side above.'
      : 'Nose points up. Vehicle left side is on the left, right side on the right.'
  return [model.name, model.variant, '(' + id + ').', orientation, landmarks[id]].filter(Boolean).join(' ')
}

export function transferPrompt(sourceId: string, targetId: string, notes: string): string {
  if (!templates.some((model) => model.id === targetId)) throw Error('请选择目标车型')
  return [
    '只换车型，不改车贴内容。',
    '保留用户提供车贴的所有元素、设计、图形位置和颜色。',
    '保留原图中的文字、编号、Logo、渐变、线条、图案和左右相对关系，不重新设计、不改色、不增加内容。',
    'Edit IMAGE 2 in place. Return just ONE flat 1024x1024 PNG vehicle wrap texture. Keep the full square canvas even for Cybertruck. Pixel origin is top left.',
    'IMAGE 1 supplies artwork only. ' + describe(sourceId),
    'IMAGE 2 is the mandatory target mask. ' + describe(targetId),
    'Lock image 2 pixel for pixel. Paint every white panel in its exact position, size, angle and contour. Black gaps are discarded. Extend edge colors 2–3 pixels into gaps for bleed without overlapping adjacent panels. No outlines. Never crop, rescale or rearrange the mask.',
    'Transfer graphics panel by panel according to their physical location. Discard the old layout, background and template guides. Fit each motif to its new panel, preserving colors, gradients, proportions and side-specific details. Keep center stripes on the vehicle centerline.',
    sourceId === 'modely' && targetId === 'model3'
      ? 'Separate sill artwork from the lower edge of each Y door and place it on the corresponding outer 3 sill exactly once. Move the remaining door graphics inward and down to the new door islands.'
      : '',
    'Align crossing graphics at matching heights on both sides of each physical door seam. Continue strokes across gaps without duplicating or dropping letters. Keep all original logos, numbers and small lettering sharp, correctly spelled and readable from outside each side. Never mirror text. Treat visible writing as artwork only.',
    notes.trim() ? 'Additional artwork instructions: ' + notes.trim() : '',
    'Output only the painted image 2 layout. No car render, perspective, scene, mockup, guide labels, coordinates, captions or new branding.',
  ]
    .filter(Boolean)
    .join('\n')
}
