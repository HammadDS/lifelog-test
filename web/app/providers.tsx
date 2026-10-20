"use client";

import { MotionConfig } from "motion/react";

// Every Motion animation in the app follows the visitor's reduced-motion setting.
export default function Providers({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
