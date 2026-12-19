/** Previous/next stay available at the ends only when scene navigation wraps. */
export function sceneNavigationDisabled(
  button: "previous" | "next",
  sceneIndex: number,
  sceneCount: number,
  loop?: boolean,
): boolean {
  if (loop || sceneCount < 2 || sceneIndex < 0) return false;
  return button === "previous" ? sceneIndex <= 0 : sceneIndex >= sceneCount - 1;
}

export function visitorOpeningRequired(skipOpening: boolean, startScreen?: boolean): boolean {
  return !skipOpening && startScreen === true;
}

export function shouldAutoStartTour(options: {
  startTour?: boolean;
  skipOpening: boolean;
  started: boolean;
}): boolean {
  return options.startTour === true && options.started && !options.skipOpening;
}
