import { CUBE_VIEWER_CONFIG } from "../../constants";
import type { PanoProjectDefinition } from "@ericchen1990/pano-view";

const position = { yaw: 10, pitch: -8 };

function source(fixture: 1 | 2 | 3 | 4) {
  return {
    viewerConfig: CUBE_VIEWER_CONFIG,
    baseUrl: `/fixtures/panorama/cube-tiles/${fixture}`,
  };
}

function jump(id: string, sceneId: string, yaw: number) {
  return {
    id,
    type: "graphic" as const,
    position: { ...position, yaw },
    graphic: { kind: "arrow" as const },
    action: { type: "scene" as const, sceneId },
  };
}

const sector = {
  angle: 70,
  radius: 56,
  followFov: false,
  color: "#ffffff",
  opacity: 0.75,
  gradient: {
    type: "radial" as const,
    stops: [
      { offset: 0, color: "#ffffff", opacity: 1 },
      { offset: 1, color: "#ffffff", opacity: 0 },
    ],
  },
};

function floorMap(
  spots: { id: string; sceneId: string; x: number; y: number; heading: number }[],
) {
  return {
    image: "/fixtures/maps/floor.svg",
    interaction: "zoom" as const,
    controls: { collapse: true, zoom: true },
    iconSize: 28,
    maxScale: 4,
    sector,
    spots,
  };
}

/** Two floors, one-way stairs, a direct shortcut, and one unreachable plant room. */
export const FLOOR_TOUR_PROJECT = {
  schemaVersion: 1 as const,
  title: "Two-floor tour",
  initialSceneId: "entrance",
  floors: [
    {
      id: "level-1",
      title: "Level 1",
      map: floorMap([
        { id: "entrance-spot", sceneId: "entrance", x: 0.28, y: 0.62, heading: 20 },
        { id: "hall-spot", sceneId: "hall", x: 0.62, y: 0.48, heading: -30 },
      ]),
    },
    {
      id: "level-2",
      title: "Level 2",
      map: floorMap([
        { id: "stair-spot", sceneId: "stair", x: 0.3, y: 0.42, heading: 90 },
        { id: "gallery-spot", sceneId: "gallery", x: 0.7, y: 0.55, heading: 160 },
      ]),
    },
  ],
  scenes: [
    {
      id: "entrance",
      title: "Entrance",
      floorId: "level-1",
      zone: "entry",
      source: source(1),
      hotspots: [jump("to-hall", "hall", -20)],
    },
    {
      id: "hall",
      title: "Hall",
      floorId: "level-1",
      zone: "public",
      source: source(2),
      hotspots: [
        jump("to-entrance", "entrance", 40),
        jump("to-stair", "stair", 0),
        jump("to-gallery", "gallery", -40),
      ],
    },
    {
      id: "stair",
      title: "Stair",
      floorId: "level-2",
      zone: "circulation",
      source: source(3),
      hotspots: [jump("to-gallery", "gallery", 15)],
    },
    {
      id: "gallery",
      title: "Gallery",
      floorId: "level-2",
      zone: "public",
      source: source(4),
      hotspots: [jump("to-stair", "stair", -15)],
    },
    {
      id: "plant",
      title: "Plant room",
      floorId: "level-2",
      zone: "service",
      source: source(1),
    },
  ],
} satisfies PanoProjectDefinition;
