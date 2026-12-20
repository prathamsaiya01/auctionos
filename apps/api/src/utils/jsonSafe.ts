/**
 * Express JSON replacer ensuring any BigInt reaching a response boundary is serialized
 * losslessly to a decimal string instead of throwing `TypeError: Do not know how to serialize a BigInt`.
 */
export function bigIntJsonReplacer(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}

/**
 * Safely converts a Prisma BigInt or numeric monetary field for API JSON DTOs.
 * Values within IEEE-754 safe integer bounds become `number` (matching frontend contracts);
 * values exceeding `Number.MAX_SAFE_INTEGER` stay decimal `string` to avoid precision loss.
 */
export function toSafeMonetaryNumber<T extends number | null = number | null>(
  value: bigint | number | null | undefined,
  fallback: T = null as T
): number | string | T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'bigint') {
    if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number(value);
    }
    return value.toString();
  }
  return Number.isFinite(value) ? value : fallback;
}
