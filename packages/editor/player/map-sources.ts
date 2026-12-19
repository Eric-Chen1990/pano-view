import type { PanoGeoMapSource } from "@ericchen1990/pano-view";

function isWebUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** The hosting site supplies these browser-visible settings independently of the project ZIP. */
export function parseMapSources(input: unknown): PanoGeoMapSource[] {
  if (!Array.isArray(input)) throw new Error("Expected an array of map sources.");
  const ids = new Set<string>();
  return input.map((item, index) => {
    const invalid = () => new Error(`Invalid online map source at index ${index}.`);
    if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid();
    const source: Record<string, unknown> = item;
    const { id, label, kind } = source;
    if (typeof id !== "string" || !id.trim() || ids.has(id) || typeof label !== "string" || !label.trim()) throw invalid();
    ids.add(id);
    const base = { id, label };
    const mapType = source.mapType;
    if (mapType !== undefined && mapType !== "road" && mapType !== "satellite") throw invalid();
    switch (kind) {
      case "xyz": {
        const { urlTemplate, attribution, attributionUrl, minZoom, maxZoom } = source;
        if (typeof urlTemplate !== "string" || !isWebUrl(urlTemplate) ||
          !["{z}", "{x}", "{y}"].every((token) => urlTemplate.includes(token)) ||
          typeof attribution !== "string" || !attribution.trim() ||
          (attributionUrl !== undefined && (typeof attributionUrl !== "string" || !isWebUrl(attributionUrl))) ||
          (minZoom !== undefined && (typeof minZoom !== "number" || !Number.isInteger(minZoom) || minZoom < 0 || minZoom > 24)) ||
          (maxZoom !== undefined && (typeof maxZoom !== "number" || !Number.isInteger(maxZoom) || maxZoom < 0 || maxZoom > 24))) throw invalid();
        return { ...base, kind, urlTemplate, attribution, attributionUrl, minZoom, maxZoom };
      }
      case "google": {
        const { apiKey, region, coordinateSystem } = source;
        if (typeof apiKey !== "string" || !apiKey.trim() || (region !== undefined && typeof region !== "string") ||
          (coordinateSystem !== undefined && coordinateSystem !== "wgs84" && coordinateSystem !== "gcj02")) throw invalid();
        return { ...base, kind, apiKey, region, coordinateSystem, mapType };
      }
      case "amap": {
        const { apiKey, serviceHost } = source;
        if (typeof apiKey !== "string" || !apiKey.trim() || typeof serviceHost !== "string" || !isWebUrl(serviceHost)) throw invalid();
        return { ...base, kind, apiKey, serviceHost, mapType };
      }
      case "baidu":
        if (typeof source.ak !== "string" || !source.ak.trim()) throw invalid();
        return { ...base, kind, ak: source.ak, mapType };
      default:
        throw invalid();
    }
  });
}
