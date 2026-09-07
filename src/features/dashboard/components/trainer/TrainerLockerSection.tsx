import React from "react";
import { LockerQuickChipsRow } from "../home/LockerQuickChipsRow";

type Props = {
  accountType: string | null;
  onOpenFeature: (id: string, extra?: any) => void;
  onOpenSurface: (id: string, extra?: any) => void;
};

export function TrainerLockerSection({ accountType, onOpenSurface }: Props) {
  return <LockerQuickChipsRow accountType={accountType} onOpenSurface={onOpenSurface} />;
}
