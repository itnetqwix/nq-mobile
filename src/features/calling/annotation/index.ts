export type {
  AnnotationShapeKind,
  AnnotationStroke,
  AnnotationTool,
  CanvasSize,
  LayerPoint,
  LayerUV,
  MediaRect,
} from "./types";
export { ANNOTATION_EVENTS } from "./types";

export {
  absolutePointsToUV,
  clampUV,
  layerPointToUV,
  mapUVAcrossSizes,
  scalePointByCanvasSize,
  strokeUVsToLayerPoints,
  uvToLayerPoint,
} from "./coords";

export { parseAnnotationPayload, serializeAnnotationStroke } from "./serialize";
export { AnnotationCanvas } from "./AnnotationCanvas";
export { AnnotationLayer } from "./AnnotationLayer";
export { AnnotationToolbar } from "./AnnotationToolbar";
export { useAnnotationSync } from "./useAnnotationSync";
export {
  projectAnnotationStrokesForBurnIn,
  annotationStrokeToAbsolute,
  annotationStrokesToBurnInRemote,
} from "./burnIn";
