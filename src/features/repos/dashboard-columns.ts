import type { DashboardSort } from './dashboard'
import { columns } from './health'

export type Column = {
  id: string
  label: string
  sort?: DashboardSort
  health?: string
  min: number
  width: number
}
export type ColumnLayout = { visible: string[]; widths: Record<string, number> }
export type LayoutKey = 'compact-phone' | 'compact-desktop' | 'matrix-phone' | 'matrix-desktop'
export type ColumnPreferences = Partial<Record<LayoutKey, ColumnLayout>>
export const COLUMN_PREFERENCES_KEY = 'gittidy.dashboard-columns.v1'
export const MAX_WIDTH = 1200

const basic: Column[] = [
  { id: 'repo', label: 'Repo', sort: 'name', min: 148, width: 240 },
  { id: 'score', label: 'Score', sort: 'score', min: 84, width: 108 },
  { id: 'fix', label: 'Fix first', min: 116, width: 180 },
  { id: 'stars', label: 'Stars', sort: 'stars', min: 68, width: 76 },
  { id: 'updated', label: 'Updated', sort: 'updated', min: 96, width: 116 },
]
const matrix: Column[] = columns.map((label) => {
  const text = ['Stack', 'Database', 'Deploy', 'Last push'].includes(label)
  const score = ['Overall', 'Health', 'Complete'].includes(label)
  return { id: `health:${label}`, label, health: label, min: text ? 96 : score ? 84 : 64,
    width: text ? 150 : Math.max(score ? 98 : 72, label.length * 7 + 32) }
})

export function availableColumns(key: LayoutKey): Column[] {
  return key.startsWith('matrix') ? [...basic, ...matrix] : basic
}
export function defaultLayout(key: LayoutKey): ColumnLayout {
  const visible = key.endsWith('phone')
    ? ['repo', 'score', ...(key.startsWith('matrix') ? ['health:Overall'] : [])]
    : availableColumns(key).map(({ id }) => id)
  return { visible, widths: {} }
}
export function clampColumnWidth(column: Column, width: number) {
  return Math.min(MAX_WIDTH, Math.max(column.min, Math.round(width)))
}
export function readColumnPreferences(raw: string | null): ColumnPreferences {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || !parsed) return {}
    const preferences: ColumnPreferences = {}
    for (const key of ['compact-phone', 'compact-desktop', 'matrix-phone', 'matrix-desktop'] as const) {
      const value = (parsed as Record<string, unknown>)[key]
      if (typeof value !== 'object' || !value) continue
      const { visible, widths } = value as Partial<ColumnLayout>
      if (!Array.isArray(visible)) continue
      const valid = availableColumns(key)
      const safeWidths: Record<string, number> = {}
      for (const column of valid) {
        const width = widths?.[column.id]
        if (typeof width === 'number' && Number.isFinite(width)) safeWidths[column.id] = clampColumnWidth(column, width)
      }
      preferences[key] = { visible: valid.filter(({ id }) => id === 'repo' || visible.includes(id)).map(({ id }) => id), widths: safeWidths }
    }
    return preferences
  } catch {
    return {}
  }
}

/** Fit only an uncustomized column into surplus space. Explicit widths stay exact;
 * when chosen columns need more room, the table itself scrolls, not the page. */
export function fitColumns(key: LayoutKey, layout: ColumnLayout, available: number) {
  const visible = availableColumns(key).filter(({ id }) => id === 'repo' || layout.visible.includes(id))
  const phone = key.endsWith('phone')
  const widths = visible.map((column) => layout.widths[column.id] ?? (phone ? column.min : column.width))
  const shortage = widths.reduce((sum, width) => sum + width, 0) - Math.floor(available)
  if (available > 0 && shortage > 0) {
    const capacities = visible.map((column, index) => layout.widths[column.id] === undefined ? widths[index] - column.min : 0)
    const shrink = Math.min(shortage, capacities.reduce((sum, width) => sum + width, 0))
    let left = shrink
    let capacity = capacities.reduce((sum, width) => sum + width, 0)
    // Shrink flexible columns proportionally before introducing internal scrolling.
    capacities.forEach((room, index) => {
      if (room === 0) return
      const take = Math.min(room, Math.round(left * room / capacity))
      widths[index] -= take
      left -= take
      capacity -= room
    })
  }
  const remaining = Math.max(0, Math.floor(available) - widths.reduce((sum, width) => sum + width, 0))
  const flex = visible.findIndex(({ id }) => layout.widths[id] === undefined && ['repo', 'fix', 'health:Stack', 'health:Database', 'health:Deploy'].includes(id))
  if (flex !== -1) widths[flex] += remaining
  return visible.map((column, index) => ({ ...column, actualWidth: widths[index] }))
}
