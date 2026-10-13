/**
 * Skia drawing surface — Practice-style layer-local gestures; sync in layer UV.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Canvas, matchFont, Path, Skia, Text as SkiaText, type SkPath } from "@shopify/react-native-skia";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";

import { useThemedStyles } from "../../../theme";
import {
  annotationStrokeScale,
  canvasPointToContentUV,
  contentUVToCanvasPoint,
  isOverlayPointInContent,
  overlayPointToLocalVideoPoint,
  localVideoPointToOverlayPoint,
  type AnnotationFitMode,
  type ContentAspect,
} from "../annotationCoords";
import { meetingTheme } from "../meetingTheme";
import { layerPointToUV, uvToLayerPoint } from "./coords";
import { annotationStrokePath, freehandPathFromPoints, shapePath } from "./strokePaths";
import type {
  AnnotationShapeKind,
  AnnotationStroke,
  AnnotationTool,
  CanvasSize,
  LayerPoint,
} from "./types";
import type { PanPoint } from "../clipZoomPanUtils";

type LocalStroke = { path: SkPath; color: string; width: number };

const TEXT_FONT_SIZE = 16;

function isTextStroke(s: AnnotationStroke): boolean {
  return !!s.text;
}

type Props = {
  enabled: boolean;
  showRemoteLayer?: boolean;
  /** Trainer: render only from remoteStrokes (buffer), not local duplicates. */
  commitToRemoteLayer?: boolean;
  tool?: AnnotationTool;
  color?: string;
  strokeWidth?: number;
  remoteStrokes?: AnnotationStroke[];
  paneIndex?: 0 | 1;
  stage?: "clip" | "live";
  targetUserId?: string | null;
  /** Filter remotes to this pane when set. */
  filterPaneIndex?: 0 | 1 | null;
  /**
   * Intrinsic size of the media under this layer. When set, strokes are stored
   * and synced in SOURCE-media UV instead of layer UV. Required for live tiles:
   * a phone's portrait tile and a laptop's landscape tile `cover`-crop the same
   * stream differently, so layer UVs name different pixels on each device.
   */
  contentAspect?: ContentAspect | null;
  contentFit?: AnnotationFitMode;
  zoomPan?: { zoom: number; pan: PanPoint } | null;
  onStrokeComplete?: (stroke: AnnotationStroke, canvasSize: CanvasSize) => void;
};

export function AnnotationCanvas({
  enabled,
  showRemoteLayer = false,
  commitToRemoteLayer = false,
  tool = "freehand",
  color = meetingTheme.danger,
  strokeWidth = 4,
  remoteStrokes = [],
  paneIndex = 0,
  stage = "clip",
  targetUserId = null,
  filterPaneIndex = null,
  contentAspect = null,
  contentFit = "cover",
  zoomPan = null,
  onStrokeComplete,
}: Props) {
  const [strokes, setStrokes] = useState<LocalStroke[]>([]);
  const [textLabels, setTextLabels] = useState<AnnotationStroke[]>([]);
  const [current, setCurrent] = useState<LocalStroke | null>(null);
  const pointsRef = useRef<LayerPoint[]>([]);
  const startRef = useRef<LayerPoint | null>(null);
  const fontCacheRef = useRef(new Map<number, ReturnType<typeof matchFont>>());
  const canvasSizeRef = useRef<CanvasSize>({ width: 1, height: 1 });
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({ width: 1, height: 1 });

  const [textModalOpen, setTextModalOpen] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [textAnchor, setTextAnchor] = useState<LayerPoint | null>(null);

  const textModalStyles = useThemedStyles((c) =>
    StyleSheet.create({
      textModalBackdrop: {
        flex: 1,
        backgroundColor: meetingTheme.scrim,
        justifyContent: "center",
        padding: 24,
      },
      textModalCard: {
        backgroundColor: c.surfaceElevated,
        borderRadius: 12,
        padding: 16,
      },
      textModalTitle: {
        fontSize: 16,
        fontWeight: "700",
        color: c.text,
        marginBottom: 10,
      },
      textInput: {
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
        color: c.text,
      },
      textModalActions: {
        flexDirection: "row",
        justifyContent: "flex-end",
        gap: 10,
        marginTop: 14,
      },
      textModalBtnSecondary: { paddingHorizontal: 14, paddingVertical: 8 },
      textModalBtnSecondaryText: { color: c.textMuted, fontWeight: "600" },
      textModalBtnPrimary: {
        backgroundColor: c.brandNavy,
        borderRadius: 8,
        paddingHorizontal: 16,
        paddingVertical: 8,
      },
      textModalBtnPrimaryText: { color: c.brandTextOn, fontWeight: "600" },
    })
  );

  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const strokeWidthRef = useRef(strokeWidth);
  const paneIndexRef = useRef(paneIndex);
  const stageRef = useRef(stage);
  const targetUserIdRef = useRef(targetUserId);
  toolRef.current = tool;
  colorRef.current = color;
  strokeWidthRef.current = strokeWidth;
  paneIndexRef.current = paneIndex;
  stageRef.current = stage;
  targetUserIdRef.current = targetUserId;

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    const size = { width, height };
    canvasSizeRef.current = size;
    setCanvasSize(size);
  }, []);

  const contentAspectRef = useRef(contentAspect);
  const contentFitRef = useRef(contentFit);
  const zoomPanRef = useRef(zoomPan);
  contentAspectRef.current = contentAspect;
  contentFitRef.current = contentFit;
  zoomPanRef.current = zoomPan;

  const overlayFrame = (size: CanvasSize) => ({
    width: size.width,
    height: size.height,
    offsetX: 0,
    offsetY: 0,
  });

  const emitStroke = useCallback(
    (stroke: AnnotationStroke) => {
      const size = canvasSizeRef.current;
      const aspect = contentAspectRef.current;
      onStrokeComplete?.(
        {
          ...stroke,
          paneIndex: stageRef.current === "clip" ? paneIndexRef.current : undefined,
          stage: stageRef.current,
          targetUserId: targetUserIdRef.current,
          ...(aspect
            ? { contentAspect: aspect, contentFit: contentFitRef.current }
            : {}),
        },
        size
      );
    },
    [onStrokeComplete]
  );

  /** Layer px → the UV space this layer syncs in (source-media when aspect known). */
  const pointToSyncUV = useCallback((x: number, y: number, size: CanvasSize) => {
    const aspect = contentAspectRef.current;
    const zp = zoomPanRef.current;
    const local =
      aspect && aspect.width > 0 && aspect.height > 0
        ? overlayPointToLocalVideoPoint(
            x,
            y,
            overlayFrame(size),
            aspect,
            contentFitRef.current,
            zp
          )
        : { x, y };
    if (aspect && aspect.width > 0 && aspect.height > 0) {
      const uv = canvasPointToContentUV(
        local.x,
        local.y,
        size.width,
        size.height,
        aspect,
        contentFitRef.current
      );
      if (uv) return uv;
    }
    return layerPointToUV(local.x, local.y, size);
  }, []);

  /** Inverse of {@link pointToSyncUV} — used to paint incoming strokes. */
  const syncUVToPoint = useCallback(
    (u: number, v: number, size: CanvasSize, aspect?: ContentAspect | null, fit?: AnnotationFitMode) => {
      const a = aspect ?? contentAspectRef.current;
      const zp = zoomPanRef.current;
      const f = fit ?? contentFitRef.current;
      if (a && a.width > 0 && a.height > 0) {
        const p = contentUVToCanvasPoint(u, v, size.width, size.height, a, f);
        if (p) {
          return localVideoPointToOverlayPoint(p.x, p.y, overlayFrame(size), a, f, zp);
        }
      }
      return uvToLayerPoint(u, v, size);
    },
    []
  );

  const toUVStroke = useCallback(
    (
      pts: LayerPoint[],
      kind: AnnotationShapeKind,
      bounds?: { x0: number; y0: number; x1: number; y1: number },
      text?: string
    ): AnnotationStroke => {
      const size = canvasSizeRef.current;
      const stroke: AnnotationStroke = {
        points: pts.map((p) => pointToSyncUV(p.x, p.y, size)),
        color: colorRef.current,
        width: strokeWidthRef.current,
        kind,
        text,
      };
      if (bounds) {
        const a = pointToSyncUV(bounds.x0, bounds.y0, size);
        const b = pointToSyncUV(bounds.x1, bounds.y1, size);
        stroke.shapeBounds = { u0: a.u, v0: a.v, u1: b.u, v1: b.v };
      }
      return stroke;
    },
    [pointToSyncUV]
  );

  const finishShape = useCallback(
    (x0: number, y0: number, x1: number, y1: number) => {
      const t = toolRef.current;
      const path = shapePath(t, x0, y0, x1, y1);
      if (!commitToRemoteLayer) {
        setStrokes((s) => [...s, { path, color: colorRef.current, width: strokeWidthRef.current }]);
      }
      setCurrent(null);
      emitStroke(
        toUVStroke([], t as AnnotationShapeKind, { x0, y0, x1, y1 })
      );
    },
    [commitToRemoteLayer, emitStroke, toUVStroke]
  );

  const finishFreehand = useCallback(() => {
    const pts = [...pointsRef.current];
    pointsRef.current = [];
    startRef.current = null;
    setCurrent(null);
    if (pts.length > 1) {
      if (!commitToRemoteLayer) {
        const path = freehandPathFromPoints(pts);
        setStrokes((s) => [
          ...s,
          { path, color: colorRef.current, width: strokeWidthRef.current },
        ]);
      }
      emitStroke(toUVStroke(pts, "stroke"));
    }
  }, [commitToRemoteLayer, emitStroke, toUVStroke]);

  const openTextModal = useCallback((x: number, y: number) => {
    setTextAnchor({ x, y });
    setTextDraft("");
    setTextModalOpen(true);
  }, []);

  const confirmText = useCallback(() => {
    const anchor = textAnchor;
    const value = textDraft.trim();
    setTextModalOpen(false);
    setTextAnchor(null);
    if (!anchor || !value) return;
    const stroke = toUVStroke([anchor], "text", undefined, value);
    // Optimistic local paint so Expert sees text immediately (buffer sync below).
    setTextLabels((t) => [...t, stroke]);
    emitStroke(stroke);
  }, [emitStroke, textAnchor, textDraft, toUVStroke]);

  // Expert: textLabels stay in sync with the stroke buffer so undo/clear match
  // what's on screen and what screenshots burn in.
  useEffect(() => {
    if (!commitToRemoteLayer) return;
    setTextLabels(
      remoteStrokes.filter((s) => {
        if (!isTextStroke(s)) return false;
        if (
          filterPaneIndex != null &&
          s.paneIndex != null &&
          s.paneIndex !== filterPaneIndex
        ) {
          return false;
        }
        if (stage === "live" && s.stage === "clip") return false;
        if (stage === "clip" && s.stage === "live") return false;
        return true;
      })
    );
  }, [commitToRemoteLayer, filterPaneIndex, remoteStrokes, stage]);

  const updateFreehand = useCallback((x: number, y: number) => {
    pointsRef.current.push({ x, y });
    setCurrent({
      path: freehandPathFromPoints(pointsRef.current),
      color: colorRef.current,
      width: strokeWidthRef.current,
    });
  }, []);

  const updateShapePreview = useCallback((x0: number, y0: number, x1: number, y1: number) => {
    setCurrent({
      path: shapePath(toolRef.current, x0, y0, x1, y1),
      color: colorRef.current,
      width: strokeWidthRef.current,
    });
  }, []);

  const onPanStart = useCallback(
    (x: number, y: number) => {
      const t = toolRef.current;
      const size = canvasSizeRef.current;
      const aspect = contentAspectRef.current;
      // Inverse zoom/pan before the contain gate — raw overlay coords reject
      // touches on the zoomed picture that still map into content UV.
      if (aspect && aspect.width > 0 && aspect.height > 0) {
        const local = overlayPointToLocalVideoPoint(
          x,
          y,
          overlayFrame(size),
          aspect,
          contentFitRef.current,
          zoomPanRef.current
        );
        if (
          !isOverlayPointInContent(
            local.x,
            local.y,
            size.width,
            size.height,
            aspect,
            contentFitRef.current
          )
        ) {
          return;
        }
      }
      if (t === "text") {
        openTextModal(x, y);
        return;
      }
      startRef.current = { x, y };
      pointsRef.current = [{ x, y }];
      if (t === "freehand") {
        updateFreehand(x, y);
      } else {
        updateShapePreview(x, y, x, y);
      }
    },
    [openTextModal, updateFreehand, updateShapePreview]
  );

  const onPanUpdate = useCallback(
    (x: number, y: number) => {
      const t = toolRef.current;
      if (t === "text") return;
      const start = startRef.current;
      if (!start) return;
      if (t === "freehand") {
        updateFreehand(x, y);
      } else {
        updateShapePreview(start.x, start.y, x, y);
      }
    },
    [updateFreehand, updateShapePreview]
  );

  const onPanEnd = useCallback(
    (x: number, y: number) => {
      const t = toolRef.current;
      if (t === "text") return;
      const start = startRef.current;
      if (t === "freehand") {
        finishFreehand();
        return;
      }
      if (start) {
        finishShape(start.x, start.y, x, y);
      }
      startRef.current = null;
    },
    [finishFreehand, finishShape]
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .minDistance(0)
        // Keep draw gestures from fighting clip pinch/pan while armed.
        .shouldCancelWhenOutside(false)
        .onStart((e) => {
          runOnJS(onPanStart)(e.x, e.y);
        })
        .onUpdate((e) => {
          runOnJS(onPanUpdate)(e.x, e.y);
        })
        .onEnd((e) => {
          runOnJS(onPanEnd)(e.x, e.y);
        }),
    [enabled, onPanEnd, onPanStart, onPanUpdate]
  );

  const visibleRemotes = useMemo(() => {
    return remoteStrokes.filter((s) => {
      if (filterPaneIndex != null && s.paneIndex != null && s.paneIndex !== filterPaneIndex) {
        return false;
      }
      if (stage === "live" && s.stage === "clip") return false;
      if (stage === "clip" && s.stage === "live") return false;
      // Text is always painted via displayTextLabels (expert: local labels, enthusiast:
      // remote labels). Drawing it here too doubled it on the enthusiast side.
      if (isTextStroke(s)) return false;
      return true;
    });
  }, [filterPaneIndex, remoteStrokes, stage]);

  /** Line width / text size follow the video's on-screen size, like the UV positions do. */
  const strokeScaleFor = useCallback(
    (stroke: AnnotationStroke) =>
      annotationStrokeScale(
        stroke.sourceCanvasSize,
        canvasSize,
        stroke.contentAspect ?? contentAspect,
        stroke.contentFit ?? contentFit
      ),
    [canvasSize, contentAspect, contentFit]
  );

  const fontForSize = useCallback((size: number) => {
    const key = Math.round(size);
    const cache = fontCacheRef.current;
    let f = cache.get(key);
    if (!f) {
      // ponytail: matchFont can return null on first frame — keep trying each render.
      f = matchFont({ fontSize: key }) ?? undefined;
      if (f) cache.set(key, f);
    }
    return f ?? null;
  }, []);

  const remoteRendered = useMemo(() => {
    return visibleRemotes.map((stroke, i) => {
      const size = canvasSize;
      // A stroke's own aspect wins — the sender may have drawn on a different tile.
      const toPoint = (u: number, v: number) =>
        syncUVToPoint(u, v, size, stroke.contentAspect, stroke.contentFit);
      let path: SkPath;
      let textPos: LayerPoint | null = null;
      const isText = isTextStroke(stroke);
      if (stroke.shapeBounds && !isText) {
        const a = toPoint(stroke.shapeBounds.u0, stroke.shapeBounds.v0);
        const b = toPoint(stroke.shapeBounds.u1, stroke.shapeBounds.v1);
        path = annotationStrokePath(stroke.kind, [], {
          x0: a.x,
          y0: a.y,
          x1: b.x,
          y1: b.y,
        });
      } else {
        const pts = stroke.points.map((p) => toPoint(p.u, p.v));
        path = annotationStrokePath(stroke.kind, pts);
        if (isText && pts[0]) textPos = pts[0];
      }
      const scale = strokeScaleFor(stroke);
      return {
        key: `r-${i}`,
        path,
        color: stroke.color,
        width: stroke.width * scale,
        text: isText ? stroke.text : undefined,
        textPos,
        textSize: TEXT_FONT_SIZE * scale,
      };
    });
  }, [canvasSize, strokeScaleFor, syncUVToPoint, visibleRemotes]);

  // Labels shown on this device (Expert local + Enthusiast remote receive).
  const displayTextLabels = useMemo(() => {
    if (commitToRemoteLayer) return textLabels;
    const fromRemote = remoteStrokes.filter((s) => {
      if (!isTextStroke(s)) return false;
      if (filterPaneIndex != null && s.paneIndex != null && s.paneIndex !== filterPaneIndex) {
        return false;
      }
      if (stage === "live" && s.stage === "clip") return false;
      if (stage === "clip" && s.stage === "live") return false;
      return true;
    });
    return [...fromRemote, ...textLabels];
  }, [commitToRemoteLayer, filterPaneIndex, remoteStrokes, stage, textLabels]);

  const showLocal = !commitToRemoteLayer;
  const visible = enabled || showRemoteLayer;
  if (!visible) return null;

  return (
    <View style={styles.fill} onLayout={onLayout} pointerEvents={enabled ? "auto" : "none"}>
      <GestureDetector gesture={pan}>
        <View style={styles.fill}>
          <Canvas style={styles.fill}>
            {showRemoteLayer
              ? remoteRendered.map((r) => (
                  <React.Fragment key={r.key}>
                    {r.text && r.textPos && fontForSize(r.textSize) ? (
                      <SkiaText
                        x={r.textPos.x}
                        y={r.textPos.y}
                        text={r.text}
                        color={Skia.Color(r.color)}
                        font={fontForSize(r.textSize)}
                      />
                    ) : !r.text ? (
                      <Path
                        path={r.path}
                        color={r.color}
                        style="stroke"
                        strokeWidth={r.width}
                        strokeCap="round"
                        strokeJoin="round"
                      />
                    ) : null}
                  </React.Fragment>
                ))
              : null}
            {showLocal
              ? strokes.map((s, i) => (
                  <Path
                    key={`l-${i}`}
                    path={s.path}
                    color={s.color}
                    style="stroke"
                    strokeWidth={s.width}
                    strokeCap="round"
                    strokeJoin="round"
                  />
                ))
              : null}
            {displayTextLabels.map((t, i) => {
              const uv = t.points[0];
              const p = uv
                ? syncUVToPoint(uv.u, uv.v, canvasSize, t.contentAspect, t.contentFit)
                : null;
              const font = fontForSize(TEXT_FONT_SIZE * strokeScaleFor(t));
              if (!p || !t.text || !font) return null;
              return (
                <SkiaText
                  key={`t-${i}-${t.text}`}
                  x={p.x}
                  y={p.y}
                  text={t.text}
                  color={Skia.Color(t.color)}
                  font={font}
                />
              );
            })}
            {current ? (
              <Path
                path={current.path}
                color={current.color}
                style="stroke"
                strokeWidth={current.width}
                strokeCap="round"
                strokeJoin="round"
              />
            ) : null}
          </Canvas>
        </View>
      </GestureDetector>

      <Modal visible={textModalOpen} transparent animationType="fade">
        <View style={textModalStyles.textModalBackdrop}>
          <View style={textModalStyles.textModalCard}>
            <Text style={textModalStyles.textModalTitle}>Add text</Text>
            <TextInput
              value={textDraft}
              onChangeText={setTextDraft}
              autoFocus
              style={textModalStyles.textInput}
              placeholder="Label"
              placeholderTextColor={meetingTheme.hint}
            />
            <View style={textModalStyles.textModalActions}>
              <Pressable
                style={textModalStyles.textModalBtnSecondary}
                onPress={() => {
                  setTextModalOpen(false);
                  setTextAnchor(null);
                }}
              >
                <Text style={textModalStyles.textModalBtnSecondaryText}>Cancel</Text>
              </Pressable>
              <Pressable style={textModalStyles.textModalBtnPrimary} onPress={confirmText}>
                <Text style={textModalStyles.textModalBtnPrimaryText}>Add</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject },
});
