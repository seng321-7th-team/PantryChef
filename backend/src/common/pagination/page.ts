/** `PageMeta` in api/openapi.yaml. */
export interface PageMeta {
  number: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

/** The `{ items, page }` shape of every `*Page` schema in api/openapi.yaml. */
export interface Page<T> {
  items: T[];
  page: PageMeta;
}

/** `page` (from 1) and `size` (1 to 100) after the query DTO has validated them. */
export interface PageRequest {
  page: number;
  size: number;
}

export function pageOffset(request: PageRequest): number {
  return (request.page - 1) * request.size;
}

export function pageOf<T>(items: T[], request: PageRequest, totalItems: number): Page<T> {
  return {
    items,
    page: {
      number: request.page,
      size: request.size,
      totalItems,
      totalPages: Math.ceil(totalItems / request.size),
    },
  };
}
