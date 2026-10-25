"use client";

import { useEffect } from "react";
import { applyPalette, isPalette, type PaletteId } from "@/lib/palettes";

/** The palette saved on the account wins over this device's copy, so a new phone gets your colours after sign-in. */
export default function PaletteSync({ palette }: { palette: PaletteId }) {
  useEffect(() => {
    if (isPalette(palette)) applyPalette(palette);
  }, [palette]);
  return null;
}
