// URL ownership is stable for the lifetime of a tab, including pending uploads.
export function contextPrefix() {
  return typeof location !== "undefined"
    ? location.pathname.match(
        /^\/w\/(personal-[a-f0-9]{16}|default)(?=\/)/,
      )?.[0] || ""
    : "";
}
export function contextID() {
  return contextPrefix().split("/").pop() || "default";
}
export function apiURL(path: string) {
  return contextPrefix() + path;
}
export function contextStorageKey(key: string) {
  const id = contextID();
  return id === "default" ? key : `${id}:${key}`;
}
export function scopeAPIResponse(value: unknown, key = ""): unknown {
  if (typeof value === "string")
    return /(?:url|src|href)$/i.test(key) && value.startsWith("/api/")
      ? apiURL(value)
      : value;
  if (Array.isArray(value)) return value.map((v) => scopeAPIResponse(v, key));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, scopeAPIResponse(v, k)]),
    );
  return value;
}
