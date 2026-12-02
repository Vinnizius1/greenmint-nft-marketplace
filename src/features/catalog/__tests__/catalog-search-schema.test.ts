import { describe, expect, it } from 'vitest'
import { CatalogSearchSchema } from '@/shared/contracts'

describe('Fatia 3 — CatalogSearchSchema URL Normalization', () => {
  it('parses single string and CSV multi-value params safely', () => {
    const parsed = CatalogSearchSchema.parse({
      q: 'emerald',
      categories: 'digital-art,3d-art',
      networks: 'ethereum',
      tab: 'trending',
      minPrice: '0.50',
      maxPrice: '2.50',
      sort: 'price_asc',
      page: '2',
      clean: '1',
    })

    expect(parsed).toEqual({
      q: 'emerald',
      categories: ['digital-art', '3d-art'],
      networks: ['ethereum'],
      tab: 'trending',
      minPrice: '0.50',
      maxPrice: '2.50',
      sort: 'price_asc',
      page: 2,
      clean: 1,
    })
  })

  it('falls back gracefully on invalid enum values and negative pages', () => {
    const parsed = CatalogSearchSchema.parse({
      categories: ['digital-art', 'invalid-cat'],
      networks: ['polygon', 'bitcoin'],
      tab: 'unknown',
      sort: 'weird',
      page: -5,
    })

    expect(parsed.categories).toEqual(['digital-art'])
    expect(parsed.networks).toEqual(['polygon'])
    expect(parsed.tab).toBe('all')
    expect(parsed.sort).toBe('recent')
    expect(parsed.page).toBe(1)
  })
})
