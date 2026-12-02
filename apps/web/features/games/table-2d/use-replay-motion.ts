import { useState } from "react";
import type { TableMotionOptions } from "./motion";

export function useReplayMotion(scope: string, playing: boolean, delay: number) {
  const [revision, setRevision] = useState(0);
  const [stepping, setStepping] = useState(false);
  const options: TableMotionOptions = {
    scope: `${scope}:${revision}`,
    paused: !playing && !stepping,
    timeScale: 1000 / delay,
  };
  return {
    options,
    canStepWhilePresenting: !playing && !stepping,
    step: () => setStepping(true),
    toggle: () => setStepping(false),
    seek: () => {
      setStepping(false);
      setRevision(value => value + 1);
    },
  };
}
