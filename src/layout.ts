import type { Farm } from './farm.ts'

export type Position = { x: number; y: number; width: number; length: number }
export type MapItem = { id: string; name: string; kind: 'barn' | 'warehouse' | 'pen'; position?: Position }
export const warehouseId = 'warehouse'

export function mapSize(scope: string) {
  const size = scope === 'farm' ? 16 : 14
  return { columns: size, rows: size }
}

export function overlaps(a: Position, b: Position) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.length && a.y + a.length > b.y
}

export function layoutError(scope: string, position: Position, others: Position[]) {
  const { columns, rows } = mapSize(scope)
  const { x, y, width, length } = position
  if (![x, y, width, length].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || length < 1 || x + width > columns || y + length > rows) {
    return 'ตำแหน่งหรือขนาดอยู่นอกขอบผัง'
  }
  if (others.some(other => overlaps(position, other))) return 'พื้นที่นี้ทับกับรายการอื่น'
  return ''
}

export function mapItems(farm: Farm, scope: string): MapItem[] {
  const items: MapItem[] = scope === 'farm'
    ? [...farm.barns.map(barn => ({ ...barn, kind: 'barn' as const })), { id: warehouseId, name: 'คลังอาหาร', kind: 'warehouse' }]
    : farm.pens.filter(pen => pen.barn === scope).map(pen => ({ ...pen, kind: 'pen' as const }))
  const saved = farm.layouts?.[scope] ?? {}
  const occupied = items.flatMap(item => saved[item.id] ? [saved[item.id]] : [])
  const { columns, rows } = mapSize(scope)
  return items.map(item => {
    if (saved[item.id]) return { ...item, position: saved[item.id] }
    const width = scope === 'farm' ? (item.kind === 'warehouse' ? 3 : 4) : 3
    const length = scope === 'farm' ? 3 : 2
    const attempt = (step: number, inset: number) => {
      for (let y = inset; y + length <= rows; y += step) {
        for (let x = inset; x + width <= columns; x += step) {
          const position = { x, y, width, length }
          if (!occupied.some(other => overlaps(position, other))) return position
        }
      }
    }
    const position = attempt(scope === 'farm' ? 5 : 4, 1) ?? attempt(1, 0)
    if (position) occupied.push(position)
    return { ...item, position }
  })
}

