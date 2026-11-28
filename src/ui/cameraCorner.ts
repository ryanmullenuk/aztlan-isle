/**
 * Where the screen's camera sits, so the controls make room for it in the right way.
 *
 * Most iPhones keep their camera in the middle of an edge (the Dynamic Island): in portrait it is in
 * the top safe area, and on its side the left and right safe areas are equal, so keeping every
 * control inside the safe area is right. The iPhone Duo keeps its camera hole in a corner instead,
 * and iOS reports a margin down that whole side. There, pushing the whole interface in from that
 * side leaves the bottom bar and pop-ups off-centre, so only the control in the camera's corner
 * moves, down (or up) out of its way, and everything else uses the full width.
 */
export interface Insets { t: number; r: number; b: number; l: number }

export interface CameraLayout {
  /** Side margins for controls along the left and right edges. */
  edgeL: number;
  edgeR: number;
  /** The corner holding the camera, if it is in one. */
  corner: 'tl' | 'tr' | 'bl' | 'br' | null;
  /** How far the control in that corner moves along the edge to clear the camera. */
  drop: number;
}

/** A side margin this much larger than the other means a camera in a corner, not a centred notch. */
const LOPSIDED = 20;

export function cameraLayout(s: Insets, width: number, height: number): CameraLayout {
  const lopsided = Math.abs(s.l - s.r) > LOPSIDED && Math.min(s.l, s.r) < LOPSIDED;
  if (!lopsided) return { edgeL: s.l, edgeR: s.r, corner: null, drop: 0 };
  const right = s.r > s.l, side = Math.max(s.l, s.r);
  // The Duo's camera is at the top right when it is held upright; turning it moves the camera round
  // the corners: on its left side it is top left, the other way round bottom right, upside down
  // bottom left.
  const corner = height >= width ? (right ? 'tr' : 'bl') : (right ? 'br' : 'tl');
  // Clear of the camera hole (it sits within that side margin, about three quarters of it down).
  return { edgeL: 0, edgeR: 0, corner, drop: Math.round(Math.min(140, side * 0.75)) };
}

let probe: HTMLDivElement | null = null;

/** Read the screen's safe-area margins (CSS env values) through a hidden element. */
function readInsets(): Insets {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:env(safe-area-inset-top,0px);right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);left:env(safe-area-inset-left,0px)';
    document.body.appendChild(probe);
  }
  const r = probe.getBoundingClientRect();
  return { t: r.top, r: innerWidth - r.right, b: innerHeight - r.bottom, l: r.left };
}

/** Set the CSS variables the controls use (`--edge-l`, `--edge-r`, `--cam-tl` …). Call on every resize. */
export function applyCameraLayout(): CameraLayout | null {
  if (typeof document === 'undefined' || !document.body) return null;
  const c = cameraLayout(readInsets(), innerWidth, innerHeight), st = document.documentElement.style;
  st.setProperty('--edge-l', `${c.edgeL}px`);
  st.setProperty('--edge-r', `${c.edgeR}px`);
  for (const k of ['tl', 'tr', 'bl', 'br'] as const) st.setProperty(`--cam-${k}`, `${c.corner === k ? c.drop : 0}px`);
  st.setProperty('--cam-top', `${c.corner === 'tl' || c.corner === 'tr' ? c.drop : 0}px`);
  return c;
}
