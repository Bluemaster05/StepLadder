/**
 * Express's "trust proxy" setting from TRUST_PROXY: how many reverse proxies are in front of
 * the API, or the addresses they connect from. With it, the request log records the visitor's
 * address rather than the proxy's. Null (trust nothing) when unset, since a client could
 * otherwise claim any address.
 */
export function trustProxySetting(
  value = process.env.TRUST_PROXY,
): number | string | null {
  const setting = value?.trim();
  if (!setting) return null;
  return /^\d+$/.test(setting) ? Number(setting) : setting;
}
