/**
 * Types a hand-written stub as the class it stands in for, for passing into a constructor.
 * Member names are checked against T, but their values are not, so loosely typed vi.fn()
 * mocks fit. Only the members the test sets exist at runtime; calling anything else fails loudly.
 */
export function stub<T>(partial: { [K in keyof T]?: unknown }): T {
  return partial as T;
}
