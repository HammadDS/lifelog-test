// The app's colour palettes. Their tokens live in app/globals.css; the backend accepts the same ids (main.py PALETTES).
// Each list is the five favourite colours of men or of women in colour surveys (YouGov 2014, Hallock 2003).
// Blue tops both lists. Anyone can pick any palette: gender only decides which five Settings shows first.

export const PALETTES = [
  { id: "navy", name: "Navy", colour: "Blue", group: "man", swatch: ["#1d4ed8", "#dbeafe"] },
  { id: "forest", name: "Forest", colour: "Green", group: "man", swatch: ["#047857", "#d1fae5"] },
  { id: "graphite", name: "Graphite", colour: "Black", group: "man", swatch: ["#18181b", "#e4e4e7"] },
  { id: "crimson", name: "Crimson", colour: "Red", group: "man", swatch: ["#991b1b", "#fee2e2"] },
  { id: "ember", name: "Ember", colour: "Orange", group: "man", swatch: ["#c2410c", "#ffedd5"] },
  { id: "sky", name: "Sky", colour: "Blue", group: "woman", swatch: ["#0369a1", "#e0f2fe"] },
  { id: "lavender", name: "Lavender", colour: "Purple", group: "woman", swatch: ["#7c3aed", "#ede9fe"] },
  { id: "sage", name: "Sage", colour: "Green", group: "woman", swatch: ["#0f766e", "#ccfbf1"] },
  { id: "rose", name: "Rose", colour: "Pink", group: "woman", swatch: ["#be185d", "#fce7f3"] },
  { id: "berry", name: "Berry", colour: "Red", group: "woman", swatch: ["#be123c", "#ffe4e6"] },
] as const;

export type PaletteId = (typeof PALETTES)[number]["id"];
export const DEFAULT_PALETTE: PaletteId = "ember"; // Lifelog's own colours: no data-palette at all

export const isPalette = (v: unknown): v is PaletteId => PALETTES.some((p) => p.id === v);

/** Puts the palette on <html> (globals.css reads it) and remembers it on this device for the next first paint. */
export function applyPalette(id: PaletteId) {
  if (id === DEFAULT_PALETTE) delete document.documentElement.dataset.palette;
  else document.documentElement.dataset.palette = id;
  try {
    localStorage.setItem("palette", id);
  } catch {} // storage can be off (private windows); the account still keeps the choice
}
