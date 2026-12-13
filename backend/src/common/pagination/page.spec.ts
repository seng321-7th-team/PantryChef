import { pageOf, pageOffset } from './page';

describe('page helpers', () => {
  it('turns page and size into a row offset', () => {
    expect(pageOffset({ page: 1, size: 20 })).toBe(0);
    expect(pageOffset({ page: 3, size: 20 })).toBe(40);
  });

  it('builds PageMeta with the number of pages, rounded up', () => {
    expect(pageOf(['a'], { page: 2, size: 2 }, 3)).toEqual({
      items: ['a'],
      page: { number: 2, size: 2, totalItems: 3, totalPages: 2 },
    });
  });

  it('reports 0 pages when there are no items', () => {
    expect(pageOf([], { page: 1, size: 20 }, 0).page).toEqual({ number: 1, size: 20, totalItems: 0, totalPages: 0 });
  });
});
