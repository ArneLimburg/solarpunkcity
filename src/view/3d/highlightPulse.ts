// The opacity of the red marks on the map (pure): it pulses slowly between
// about 35 % and 60 %, or stays at the middle with reduced motion.

export const HIGHLIGHT_ALPHA_MIN = 0.35;
export const HIGHLIGHT_ALPHA_MAX = 0.6;
// a full pulse takes this long
export const HIGHLIGHT_PERIOD_MS = 3000;

export function getHighlightAlpha(timeMs: number, reducedMotion: boolean) {
  const middle = (HIGHLIGHT_ALPHA_MIN + HIGHLIGHT_ALPHA_MAX) / 2;
  if (reducedMotion) {
    return middle;
  }
  const amplitude = (HIGHLIGHT_ALPHA_MAX - HIGHLIGHT_ALPHA_MIN) / 2;
  return (
    middle + amplitude * Math.sin((2 * Math.PI * timeMs) / HIGHLIGHT_PERIOD_MS)
  );
}
