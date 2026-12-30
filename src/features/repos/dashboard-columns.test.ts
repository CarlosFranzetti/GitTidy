import { describe, expect, it } from 'vitest'
import { availableColumns, defaultLayout, fitColumns, MAX_WIDTH, readColumnPreferences } from './dashboard-columns'

describe('dashboard columns', () => {
  it('starts phone layouts with fewer columns than desktop', () => {
    expect(defaultLayout('compact-phone').visible).toEqual(['repo', 'score'])
    expect(defaultLayout('matrix-phone').visible).toEqual(['repo', 'score', 'health:Overall'])
    expect(defaultLayout('compact-desktop').visible).toHaveLength(5)
    expect(defaultLayout('matrix-desktop').visible).toHaveLength(availableColumns('matrix-desktop').length)
  })
  it('fits compact phone layout to available width and keeps custom sizes', () => {
    const phone = defaultLayout('compact-phone')
    expect(fitColumns('compact-phone', phone, 288).reduce((sum, col) => sum + col.actualWidth, 0)).toBe(288)
    const customized = fitColumns('compact-phone', { ...phone, widths: { score: 110 } }, 350)
    expect(customized.find((c) => c.id === 'score')?.actualWidth).toBe(110)
    expect(customized.find((c) => c.id === 'repo')?.actualWidth).toBe(240)
  })
  it('shrinks flexible desktop columns before causing horizontal overflow', () => {
    const fitted = fitColumns('compact-desktop', defaultLayout('compact-desktop'), 592)
    expect(fitted.every((column) => column.actualWidth >= column.min)).toBe(true)
    expect(fitted.reduce((sum, column) => sum + column.actualWidth, 0)).toBe(592)
  })
  it('does not squash additional columns below their minimums', () => {
    const layout = { visible: ['repo', 'score', 'stars', 'updated'], widths: {} }
    const fitted = fitColumns('compact-phone', layout, 288)
    expect(fitted.length).toBe(4)
    expect(fitted.every((col) => col.actualWidth >= col.min)).toBe(true)
    expect(fitted.reduce((sum, col) => sum + col.actualWidth, 0)).toBeGreaterThan(288)
  })
  it('sanitizes persisted layouts and protects Repo visibility', () => {
    const preferences = readColumnPreferences(JSON.stringify({ 'compact-phone': { visible: ['stars', 'bogus'], widths: { repo: 1, stars: 99999, updated: 'bad' } }, 'matrix-desktop': { visible: ['health:Overall'], widths: {} } }))
    expect(preferences['compact-phone']).toEqual({ visible: ['repo', 'stars'], widths: { repo: 148, stars: MAX_WIDTH } })
    expect(preferences['matrix-desktop']?.visible).toEqual(['repo', 'health:Overall'])
    expect(readColumnPreferences('{oops')).toEqual({})
    expect(readColumnPreferences(null)).toEqual({})
  })
})
