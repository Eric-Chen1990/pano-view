import type { Node } from "three/webgpu";

export const CLARITY_GAIN = 0.65;
export const CLARITY_DELTA_LIMIT = 0.12;

// Integral of the midtone weight 4Y(1-Y). Applying it to both sides of
// the difference gives the same magnitude when two samples swap places.
export const CLARITY_SIGNAL_GLSL = `
float panoClaritySignal(float luma) {
  return luma * luma * (2.0 - (4.0 / 3.0) * luma);
}`;

export function claritySignal(luma: Node<"float">) {
  return luma.mul(luma, luma.mul(-4 / 3).add(2));
}
