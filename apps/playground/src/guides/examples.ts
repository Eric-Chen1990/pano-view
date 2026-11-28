export const installViewer = "pnpm add @ericchen1990/pano-view";
export const installViewerPeers = "pnpm add three @react-three/fiber @react-three/drei @react-three/xr";

const viewerImports = 'import "@ericchen1990/pano-view/styles.css";';

export const pictureExample = `"use client";

import { PanoViewer, Sphere } from "@ericchen1990/pano-view";
${viewerImports}

export function RoomPanorama() {
  return (
    <PanoViewer style={{ height: 480 }}>
      <Sphere src="/panoramas/room.webp" previewUrl="preview.webp" />
    </PanoViewer>
  );
}`;

export const tourExample = `"use client";

import { useEffect, useState } from "react";
import { loadPanoProject, PanoViewer, ProjectScenes } from "@ericchen1990/pano-view";
${viewerImports}

export function VirtualTour() {
  const [project, setProject] = useState<Awaited<ReturnType<typeof loadPanoProject>>>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadPanoProject("/tour/project.json", { requestInit: { signal: controller.signal } })
      .then(setProject)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed) return <p role="alert">Could not load the tour.</p>;
  if (!project) return <p role="status">Loading the tour…</p>;
  return (
    <PanoViewer style={{ height: 480 }}>
      <ProjectScenes project={project} />
    </PanoViewer>
  );
}`;

export const tourProject = {
  schemaVersion: 1,
  initialSceneId: "entrance",
  scenes: [
    {
      id: "entrance",
      source: { viewerUrl: "./entrance/viewer.json" },
      hotspots: [{
        id: "enter-hall",
        type: "graphic",
        label: "Enter hall",
        position: { yaw: 0, pitch: 0 },
        graphic: { kind: "arrow", fill: "#ffffff", stroke: "#172554", strokeWidth: 24 },
        events: { click: { type: "scene", sceneId: "hall" } },
      }],
    },
    { id: "hall", source: { viewerUrl: "./hall/viewer.json" } },
  ],
} as const;

export const videoExample = `"use client";

import { PanoViewer, PanoVideo } from "@ericchen1990/pano-view";
${viewerImports}

export function TourVideo() {
  return (
    <PanoViewer style={{ height: 480 }}>
      <PanoVideo
        src="/tour/tour.mp4"
        poster="/tour/poster.jpg"
        tracks={[{ id: "en", src: "/tour/en.vtt", label: "English", srcLang: "en", kind: "captions" }]}
      />
    </PanoViewer>
  );
}`;

export const tileExample = `"use client";

import { PanoViewer, Tile } from "@ericchen1990/pano-view";
${viewerImports}

export function TiledRoom() {
  return (
    <PanoViewer style={{ height: 480 }}>
      <Tile
        baseUrl="/panoramas/room"
        urlTemplate="tiles/%s/l%l/%v/l%l_%s_%v_%h.jpg"
        multires="512,1000,2000"
        previewUrl="preview.jpg"
      />
    </PanoViewer>
  );
}`;
