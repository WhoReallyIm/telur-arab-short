import React from "react";
import { Composition } from "remotion";
import { Telur } from "./videos/telur/Telur";
import { FPS, HEIGHT_PX, TOTAL, W } from "./videos/telur/story";

/**
 * Satu komposisi: TelurShort, 1080x1920, 30 fps, 2520 frame (84 s), video bisu.
 * Render 2K: tambahkan `--scale 1.3333` (semua parameter piksel pasca-proses ikut skala tinggi/1920).
 */
export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="TelurShort" component={Telur} durationInFrames={TOTAL} fps={FPS} width={W} height={HEIGHT_PX} />
  </>
);
