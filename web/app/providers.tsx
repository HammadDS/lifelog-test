"use client";

import { MotionConfig } from "motion/react";
import { EASE_OUT } from "@/lib/motion";

// Every Motion animation in the app follows the visitor's reduced-motion setting, and one with no transition of its
// own gets a quick ease-out instead of Motion's default.
export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease: EASE_OUT }}>
      {children}
    </MotionConfig>
  );
}
