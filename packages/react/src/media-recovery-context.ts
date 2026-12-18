import { createContext } from "react";
import type { MediaRecoveryRegistry } from "./media-recovery";

export const MediaRecoveryContext = createContext<MediaRecoveryRegistry | null>(null);
