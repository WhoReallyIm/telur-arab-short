import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { createStage, type Stage } from "./world";

/**
 * Komposisi TelurShort. three.js dijalankan langsung (tanpa react-three-fiber) supaya rantai pasca-proses
 * (tinta -> lens blur -> bloom -> tone map -> grade) dan crossfade dua adegan dikendalikan penuh.
 * Render tiap frame sinkron di useLayoutEffect; delayRender menahan Remotion sampai frame pertama tergambar.
 * Resolusi buffer = 1080 x devicePixelRatio, jadi `--scale 1.3333` menghasilkan 1440x2560.
 * Video ini bisu: tidak ada <Audio>, teks, atau label.
 */
export const Telur: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("Menyiapkan WebGL dan membangun dunia"));
  const released = useRef(false);

  useEffect(() => {
    try {
      stageRef.current = createStage(canvasRef.current as HTMLCanvasElement, window.devicePixelRatio || 1);
      setReady(true);
    } catch (e) {
      cancelRender(e);
    }
    return () => {
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (!ready || !stageRef.current) return;
    try {
      stageRef.current.render(frame);
    } catch (e) {
      cancelRender(e);
      return;
    }
    if (!released.current) {
      released.current = true;
      continueRender(handle);
    }
  }, [ready, frame, handle]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <canvas ref={canvasRef} style={{ width, height, display: "block" }} />
    </AbsoluteFill>
  );
};
