/**
 * Trainer annotation toolbar — shapes, color picker, text tool (web MeetingAnnotationToolbar parity).
 * Order matches web: eraser → draw toggle → tools → undo → lock → colors.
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

export type AnnotationTool =
  | "freehand"
  | "line"
  | "rect"
  | "circle"
  | "arrow"
  | "text";

const STROKE_COLORS = [...meetingTheme.annotationStrokePalette];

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
  { id: "freehand", icon: "draw", label: "Freehand" },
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        style={styles.scroll}
      >
        {drawingEnabled ? (
          <Pressable
            onPress={() => {
              haptics.warning();
              onClear();
            }}
            style={({ pressed }) => [styles.toolBtn, pressed && styles.toolBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Eraser / clear drawings"
          >
            <Icon name="eraser" size={20} color={meetingTheme.text} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => {
            haptics.impact();
            onToggleDrawing();
          }}
          style={[styles.chip, drawingEnabled && styles.chipActive]}
          accessibilityLabel={drawingEnabled ? "Stop drawing" : "Draw"}
        >
          <Icon
            name={drawingEnabled ? "draw" : "pen-off"}
            size={18}
            color={drawingEnabled ? meetingTheme.text : meetingTheme.textMuted}
          />
          <Text style={styles.chipText}>{drawingEnabled ? "Draw on" : "Draw"}</Text>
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
                  size={20}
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
                  size={20}
                  color={canUndo ? meetingTheme.text : meetingTheme.hint}
                />
              </Pressable>
            ) : null}

            {canLock && onToggleLock ? (
              <Pressable
                onPress={() => {
                  haptics.select();
                  onToggleLock();
                }}
                style={({ pressed }) => [
                  styles.toolBtn,
                  lockMode && styles.toolBtnActive,
                  pressed && styles.toolBtnPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={lockMode ? "Unlock dual scrub" : "Lock dual scrub"}
                accessibilityState={{ selected: lockMode }}
              >
                <Icon
                  name={lockMode ? "lock-closed" : "lock-open-outline"}
                  size={20}
                  color={lockMode ? meetingTheme.onPrimary : meetingTheme.text}
                />
              </Pressable>
            ) : null}

            {STROKE_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => {
                  haptics.select();
                  onColorChange(c);
                }}
                hitSlop={11}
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
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 12,
    right: 12,
    alignItems: "center",
    zIndex: 28,
    gap: 6,
  },
  paneSwitcher: {
    flexDirection: "row",
    gap: 6,
    padding: 4,
    borderRadius: 10,
    backgroundColor: meetingTheme.scrim,
  },
  paneTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: meetingTheme.chipBg,
  },
  paneTabActive: {
    backgroundColor: meetingTheme.navy,
  },
  paneTabText: {
    color: meetingTheme.bannerBody,
    fontSize: 12,
    fontWeight: "600",
  },
  paneTabTextActive: {
    color: meetingTheme.text,
  },
  scroll: {
    maxWidth: "96%",
    borderRadius: 14,
    backgroundColor: meetingTheme.toolbarBg,
  },
  scrollContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: meetingTheme.controlBg,
  },
  chipActive: {
    backgroundColor: meetingTheme.chipActiveGreen,
  },
  chipText: { color: meetingTheme.text, fontSize: 12, fontWeight: "600" },
  toolBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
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
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  colorSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "transparent",
  },
  colorSwatchActive: {
    borderColor: meetingTheme.white,
  },
});
