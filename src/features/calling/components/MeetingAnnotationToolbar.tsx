/**
 * Trainer annotation toolbar — single compact horizontal scroll row (Zoom/Meet style).
 */

import React from "react";
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { haptics } from "../../../lib/haptics";
import { meetingTheme } from "../meetingTheme";
import { Icon, type IconName } from "@/components/ui";
import { LockGlyph } from "./LockGlyph";

export type AnnotationTool =
  | "freehand"
  | "line"
  | "rect"
  | "circle"
  | "arrow"
  | "text";

const STROKE_COLORS = [...meetingTheme.annotationStrokePalette];
const ICON_SIZE = 16;
/** Keeps ~42px touch targets while buttons render at web-parity 30px. */
const HIT_SLOP = 6;

type Props = {
  tool: AnnotationTool;
  strokeColor: string;
  onToolChange: (tool: AnnotationTool) => void;
  onColorChange: (color: string) => void;
  drawingEnabled: boolean;
  onToggleDrawing: () => void;
  onClear: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
  /** Dual-clip lock scrub (web annotation toolbar lock). */
  lockMode?: boolean;
  canLock?: boolean;
  onToggleLock?: () => void;
  bottomOffset?: number;
  onLayoutHeight?: (height: number) => void;
  /** Locked dual-clip: switch which pane receives annotations. */
  clipPaneSwitcher?: {
    labels: [string, string];
    activeIndex: 0 | 1;
    onSelect: (index: 0 | 1) => void;
  };
};

const TOOLS: {
  id: AnnotationTool;
  icon: IconName;
  label: string;
}[] = [
  { id: "freehand", icon: "pencil", label: "Freehand" },
  { id: "line", icon: "minus", label: "Line" },
  { id: "rect", icon: "square-outline", label: "Rectangle" },
  { id: "circle", icon: "circle-outline", label: "Circle" },
  { id: "arrow", icon: "arrow-up-right", label: "Arrow" },
  { id: "text", icon: "text", label: "Text" },
];

export function MeetingAnnotationToolbar({
  tool,
  strokeColor,
  onToolChange,
  onColorChange,
  drawingEnabled,
  onToggleDrawing,
  onClear,
  onUndo,
  canUndo = false,
  lockMode = false,
  canLock = false,
  onToggleLock,
  bottomOffset = 160,
  onLayoutHeight,
  clipPaneSwitcher,
}: Props) {
  const handleLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h > 0) onLayoutHeight?.(h);
  };

  return (
    <View
      style={[styles.wrap, { bottom: bottomOffset }]}
      pointerEvents="box-none"
      onLayout={handleLayout}
    >
      {clipPaneSwitcher ? (
        <View style={styles.paneSwitcher}>
          {([0, 1] as const).map((idx) => {
            const active = clipPaneSwitcher.activeIndex === idx;
            const label = clipPaneSwitcher.labels[idx] || `Clip ${idx + 1}`;
            return (
              <Pressable
                key={idx}
                onPress={() => {
                  haptics.select();
                  clipPaneSwitcher.onSelect(idx);
                }}
                style={[styles.paneTab, active && styles.paneTabActive]}
                accessibilityRole="button"
                accessibilityLabel={`Annotate ${label}`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.paneTabText, active && styles.paneTabTextActive]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.rowShell}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rowContent}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            onPress={() => {
              haptics.impact();
              onToggleDrawing();
            }}
            hitSlop={HIT_SLOP}
            style={[styles.chip, drawingEnabled && styles.chipActive]}
            accessibilityLabel={drawingEnabled ? "Stop drawing" : "Draw"}
            accessibilityRole="button"
          >
            <Icon
              name={drawingEnabled ? "pencil" : "pen-off"}
              size={ICON_SIZE}
              color={drawingEnabled ? meetingTheme.text : meetingTheme.textMuted}
            />
          </Pressable>

          {drawingEnabled ? (
            <>
              {TOOLS.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    haptics.select();
                    onToolChange(t.id);
                  }}
                  hitSlop={HIT_SLOP}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    tool === t.id && styles.toolBtnActive,
                    pressed && styles.toolBtnPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: tool === t.id }}
                >
                  <Icon
                    name={t.icon}
                    size={ICON_SIZE}
                    color={tool === t.id ? meetingTheme.onPrimary : meetingTheme.text}
                  />
                </Pressable>
              ))}

              {onUndo ? (
                <Pressable
                  onPress={() => {
                    if (!canUndo) return;
                    haptics.tap();
                    onUndo();
                  }}
                  disabled={!canUndo}
                  hitSlop={HIT_SLOP}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    !canUndo && styles.toolBtnDisabled,
                    pressed && canUndo && styles.toolBtnPressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Undo last stroke"
                >
                  <Icon
                    name="arrow-undo-outline"
                    size={ICON_SIZE}
                    color={canUndo ? meetingTheme.text : meetingTheme.hint}
                  />
                </Pressable>
              ) : null}
            </>
          ) : null}

          {canLock && onToggleLock ? (
            <Pressable
              onPress={() => {
                haptics.select();
                onToggleLock();
              }}
              hitSlop={HIT_SLOP}
              style={({ pressed }) => [
                styles.toolBtn,
                lockMode && styles.toolBtnActive,
                pressed && styles.toolBtnPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={lockMode ? "Unlock dual scrub" : "Lock dual scrub"}
              accessibilityState={{ selected: lockMode }}
            >
              <LockGlyph
                locked={lockMode}
                size={ICON_SIZE}
                color={lockMode ? meetingTheme.onPrimary : meetingTheme.text}
              />
            </Pressable>
          ) : null}

          {drawingEnabled ? (
            <>
              <Pressable
                onPress={() => {
                  haptics.warning();
                  onClear();
                }}
                hitSlop={HIT_SLOP}
                style={({ pressed }) => [styles.toolBtn, pressed && styles.toolBtnPressed]}
                accessibilityRole="button"
                accessibilityLabel="Eraser / clear drawings"
              >
                <Icon name="eraser" size={ICON_SIZE} color={meetingTheme.text} />
              </Pressable>

              {STROKE_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => {
                    haptics.select();
                    onColorChange(c);
                  }}
                  hitSlop={6}
                  style={styles.colorSwatchHit}
                  accessibilityRole="button"
                  accessibilityLabel={`Color ${c}`}
                  accessibilityState={{ selected: strokeColor === c }}
                >
                  <View
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: c },
                      strokeColor === c && styles.colorSwatchActive,
                    ]}
                  />
                </Pressable>
              ))}
            </>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 8,
    right: 8,
    alignItems: "center",
    zIndex: 28,
    gap: 4,
  },
  paneSwitcher: {
    flexDirection: "row",
    gap: 4,
    padding: 3,
    borderRadius: 10,
    backgroundColor: meetingTheme.scrim,
  },
  paneTab: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: meetingTheme.chipBg,
  },
  paneTabActive: {
    backgroundColor: meetingTheme.navy,
  },
  paneTabText: {
    color: meetingTheme.bannerBody,
    fontSize: 11,
    fontWeight: "600",
  },
  paneTabTextActive: {
    color: meetingTheme.text,
  },
  rowShell: {
    maxWidth: "100%",
    borderRadius: 12,
    backgroundColor: meetingTheme.annotationToolbarBg,
    overflow: "hidden",
  },
  rowContent: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  chip: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.controlBg,
  },
  chipActive: {
    backgroundColor: meetingTheme.chipActiveGreen,
  },
  toolBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: meetingTheme.controlBg,
  },
  toolBtnActive: {
    backgroundColor: meetingTheme.toolActiveBlue,
  },
  toolBtnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  toolBtnDisabled: {
    opacity: 0.45,
  },
  colorSwatchHit: {
    width: 22,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  colorSwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  colorSwatchActive: {
    borderColor: meetingTheme.white,
  },
});
