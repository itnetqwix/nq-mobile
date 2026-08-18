/** Normalized clip pan so trainee panes match trainer crop across screen sizes. */

export type PanPoint = { x: number; y: number };

export function maxPanOffset(
  frameW: number,
  frameH: number,
  zoom: number
): { maxX: number; maxY: number } {
  if (frameW <= 0 || frameH <= 0 || zoom <= 1) {
    return { maxX: 0, maxY: 0 };
  }
  return {
    maxX: (frameW * (zoom - 1)) / 2,
    maxY: (frameH * (zoom - 1)) / 2,
  };
}

export function panToNormalized(
  pan: PanPoint,
  frameW: number,
  frameH: number,
  zoom: number
): { panNx: number; panNy: number } {
  const { maxX, maxY } = maxPanOffset(frameW, frameH, zoom);
  if (maxX <= 0 || maxY <= 0) return { panNx: 0, panNy: 0 };
  return {
    panNx: Math.max(-1, Math.min(1, pan.x / maxX)),
    panNy: Math.max(-1, Math.min(1, pan.y / maxY)),
  };
}

export function panFromNormalized(
  panNx: number,
  panNy: number,
  frameW: number,
  frameH: number,
  zoom: number
): PanPoint {
  const { maxX, maxY } = maxPanOffset(frameW, frameH, zoom);
  return {
    x: panNx * maxX,
    y: panNy * maxY,
  };
}

export function clampPanForFrame(
  pan: PanPoint,
  frameW: number,
  frameH: number,
  zoom: number
): PanPoint {
  const { maxX, maxY } = maxPanOffset(frameW, frameH, zoom);
  if (maxX <= 0 || maxY <= 0) return { x: 0, y: 0 };
  return {
    x: Math.max(-maxX, Math.min(maxX, pan.x)),
    y: Math.max(-maxY, Math.min(maxY, pan.y)),
  };
}

function containRect(
  videoW: number,
  videoH: number,
  boxW: number,
  boxH: number
): { x: number; y: number; w: number; h: number } {
  if (videoW <= 0 || videoH <= 0 || boxW <= 0 || boxH <= 0) {
    return { x: 0, y: 0, w: boxW, h: boxH };
  }
  const scale = Math.min(boxW / videoW, boxH / videoH);
  const w = videoW * scale;
  const h = videoH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

export type VisibleZoomCrop = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};

/**
 * Visible window after object-fit contain + translate+scale(center), clipped
 * to the player box. Equal-aspect boxes match `zoomedSourceRect`; letterboxed
 * players must use this or the PDF still is a wide native crop (golfer | sky)
 * instead of the zoomed view on screen.
 */
export function visibleContainZoomCrop(args: {
  videoW: number;
  videoH: number;
  boxW: number;
  boxH: number;
  zoom: number;
  panX?: number;
  panY?: number;
  panNx?: number;
  panNy?: number;
}): VisibleZoomCrop {
  const { videoW, videoH, boxW, boxH } = args;
  const full: VisibleZoomCrop = {
    sx: 0,
    sy: 0,
    sw: videoW,
    sh: videoH,
    dx: 0,
    dy: 0,
    dw: boxW,
    dh: boxH,
  };
  if (!(videoW > 0) || !(videoH > 0) || !(boxW > 0) || !(boxH > 0)) return full;

  const c = containRect(videoW, videoH, boxW, boxH);
  const containDest: VisibleZoomCrop = {
    sx: 0,
    sy: 0,
    sw: videoW,
    sh: videoH,
    dx: c.x,
    dy: c.y,
    dw: c.w,
    dh: c.h,
  };
  if (!(c.w > 0) || !(c.h > 0)) return full;

  const z = Number.isFinite(args.zoom) ? args.zoom : 1;
  let panX = args.panX;
  let panY = args.panY;
  if (panX == null || panY == null) {
    const pan = panFromNormalized(
      args.panNx ?? 0,
      args.panNy ?? 0,
      boxW,
      boxH,
      z
    );
    panX = pan.x;
    panY = pan.y;
  }
  if (z <= 1.001) return containDest;

  const cx = boxW / 2;
  const cy = boxH / 2;
  const invX = (screenX: number) => cx + (screenX - cx - panX) / z;
  const invY = (screenY: number) => cy + (screenY - cy - panY) / z;
  const fwdX = (localX: number) => cx + (localX - cx) * z + panX;
  const fwdY = (localY: number) => cy + (localY - cy) * z + panY;

  const lx0 = Math.min(invX(0), invX(boxW));
  const lx1 = Math.max(invX(0), invX(boxW));
  const ly0 = Math.min(invY(0), invY(boxH));
  const ly1 = Math.max(invY(0), invY(boxH));

  const ix0 = Math.max(c.x, lx0);
  const ix1 = Math.min(c.x + c.w, lx1);
  const iy0 = Math.max(c.y, ly0);
  const iy1 = Math.min(c.y + c.h, ly1);
  if (!(ix1 - ix0 > 0.5) || !(iy1 - iy0 > 0.5)) return containDest;

  const sx = ((ix0 - c.x) / c.w) * videoW;
  const sy = ((iy0 - c.y) / c.h) * videoH;
  const sw = ((ix1 - ix0) / c.w) * videoW;
  const sh = ((iy1 - iy0) / c.h) * videoH;

  const dx0 = Math.max(0, Math.min(boxW, fwdX(ix0)));
  const dx1 = Math.max(0, Math.min(boxW, fwdX(ix1)));
  const dy0 = Math.max(0, Math.min(boxH, fwdY(iy0)));
  const dy1 = Math.max(0, Math.min(boxH, fwdY(iy1)));

  return {
    sx: Math.max(0, Math.min(videoW, sx)),
    sy: Math.max(0, Math.min(videoH, sy)),
    sw: Math.max(1, Math.min(videoW - sx, sw)),
    sh: Math.max(1, Math.min(videoH - sy, sh)),
    dx: Math.min(dx0, dx1),
    dy: Math.min(dy0, dy1),
    dw: Math.abs(dx1 - dx0),
    dh: Math.abs(dy1 - dy0),
  };
}

/** Native-frame crop when the player box matches the video aspect. */
export function zoomedSourceRect(
  frameW: number,
  frameH: number,
  zoom: number,
  panNx = 0,
  panNy = 0
): { sx: number; sy: number; sw: number; sh: number } {
  const r = visibleContainZoomCrop({
    videoW: frameW,
    videoH: frameH,
    boxW: frameW,
    boxH: frameH,
    zoom,
    panNx,
    panNy,
  });
  return { sx: r.sx, sy: r.sy, sw: r.sw, sh: r.sh };
}
