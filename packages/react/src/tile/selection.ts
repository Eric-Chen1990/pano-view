import { Vector3, type Box3 } from "three";
import { mipmappedTextureBytes } from "./texture-manager";
import type { TileFrustum } from "./stereo-view";

type Address = { width: number; height: number };
type Candidate<A> = { address: A; bounds: Box3 };

export function tileBytes(addresses: readonly Address[]) {
  return addresses.reduce((bytes, address) => bytes + mipmappedTextureBytes(address.width, address.height), 0);
}

export function tileReservation<A extends Address>(layers: { addresses: A[] }[], key: (address: A) => string) {
  const keys = new Map<string, number>();
  for (const { addresses } of layers) {
    for (const address of addresses) keys.set(key(address), mipmappedTextureBytes(address.width, address.height));
  }
  return keys;
}

export function rankVisibleTiles<A>(
  candidates: readonly Candidate<A>[],
  visible: TileFrustum,
  alignment: (center: Vector3) => number,
  key: (address: A) => string,
  band: number,
) {
  const center = new Vector3();
  const ranked = candidates.map(({ address, bounds }) => ({
    address,
    rank: (visible.intersectsBox(bounds) ? band : 0) +
      alignment(bounds.getCenter(center).normalize()) * 49 + 50,
  }));
  ranked.sort((a, b) => b.rank - a.rank);
  const ranks = new Map<string, number>();
  for (const { address, rank } of ranked) {
    const resource = key(address);
    if (!ranks.has(resource)) ranks.set(resource, rank);
  }
  return { addresses: ranked.map(({ address }) => address), ranks };
}

/** Grid cells that cover a normalized rectangle, including partial edge tiles. */
export function gridCover(start: number, end: number, pixels: number, tileSize: number) {
  // Integer boundaries can be represented just above/below the exact edge.
  return [Math.floor(start * pixels / tileSize + 1e-9), Math.ceil(end * pixels / tileSize - 1e-9)] as const;
}

export function hasTileCoverage(
  left: number, top: number, right: number, bottom: number,
  width: number, height: number, tileSize: number,
  loaded: (col: number, row: number) => boolean,
) {
  const [firstCol, lastCol] = gridCover(left, right, width, tileSize);
  const [firstRow, lastRow] = gridCover(top, bottom, height, tileSize);
  for (let row = firstRow; row < lastRow; row++) {
    for (let col = firstCol; col < lastCol; col++) if (!loaded(col, row)) return false;
  }
  return lastCol > firstCol && lastRow > firstRow;
}
