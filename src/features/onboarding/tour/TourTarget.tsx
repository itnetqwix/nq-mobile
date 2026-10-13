import React, { useEffect, useRef } from "react";
import { View, type ViewProps } from "react-native";
import { useTour } from "./TourContext";

type Props = ViewProps & { id: string };

/** Marks a real component so the spotlight tour can cut a hole around it. */
export function TourTarget({ id, children, ...rest }: Props) {
  const ref = useRef<View | null>(null);
  const { registerTarget } = useTour();
  useEffect(() => registerTarget(id, ref), [id, registerTarget]);
  return (
    <View ref={ref} collapsable={false} {...rest}>
      {children}
    </View>
  );
}
