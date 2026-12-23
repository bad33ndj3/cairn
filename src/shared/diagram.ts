/** A named part of a drawing. The place is a share of the width and the height, so it fits every size. */
export type Part = { name: string; x: number; y: number; width: number; height: number }

/** A drawing with more parts keeps none: they would be too small to choose. */
export const mostParts = 200

/** What the frame of the diagrams says is not trusted. Only short names on one line and places inside the drawing come through. */
export function partsOf(list: unknown): Part[] {
  if (!Array.isArray(list) || list.length > mostParts) return []
  const share = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : NaN)
  return list.flatMap((p) => {
    const name = typeof p?.name === 'string' ? p.name.slice(0, 1000).replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    const x = share(p?.x)
    const y = share(p?.y)
    const width = Math.min(share(p?.width), 1 - x)
    const height = Math.min(share(p?.height), 1 - y)
    return name && width > 0 && height > 0 ? [{ name, x, y, width, height }] : []
  })
}
