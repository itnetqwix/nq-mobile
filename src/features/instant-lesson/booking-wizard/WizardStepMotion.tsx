import React from "react";
import { StyleProp, ViewStyle } from "react-native";
import { FadeInView } from "../../../lib/motion/FadeInView";

type Props = {
  stepKey: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Step content slide-in when the wizard advances. */
export function WizardStepMotion({ stepKey, children, style }: Props) {
  return (
    <FadeInView key={stepKey} style={style}>
      {children}
    </FadeInView>
  );
}
