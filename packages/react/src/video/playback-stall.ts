/**
 * A stall is time the decoder spends waiting while playback was requested.
 * Pauses and seeks are user actions and do not count.
 */
export function isUnexpectedVideoStall(input: {
  paused: boolean;
  seeking: boolean;
  readyState: number;
  haveMetadata: number;
  startupComplete: boolean;
  alreadyWaiting: boolean;
}): boolean {
  return input.startupComplete &&
    !input.alreadyWaiting &&
    !input.paused &&
    !input.seeking &&
    input.readyState >= input.haveMetadata;
}
