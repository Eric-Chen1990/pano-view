import { createContext, useContext } from "react";

export type SceneDetailReporter = {
  isWaiting: () => boolean;
  reportReady: () => void;
};

export const SceneDetailContext = createContext<SceneDetailReporter | null>(null);

export function useSceneDetailReporter(): SceneDetailReporter | null {
  return useContext(SceneDetailContext);
}
