import { useEffect, useState } from "react";

import { motion } from "./tokens";

/**
 * Whether a wait has lasted long enough to show that it is waiting: false until `waiting` has been
 * true for `ms` (300 ms by default), then true until it ends. A load that finishes sooner never
 * shows a skeleton or a spinner, so a fast answer never flashes one for a frame or two.
 */
export function useShowAfter(waiting: boolean, ms: number = motion.showAfter) {
  const [late, setLate] = useState(false);
  // A wait that ends forgets it was late (adjusted in render, so the next wait starts hidden).
  if (!waiting && late) setLate(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [ms, waiting]);
  return waiting && late;
}
