import React from "react";
import { LockerQuickChipsRow } from "../home/LockerQuickChipsRow";

type Props = {
  accountType: string | null;
  onOpenFeature: (id: any, extra?: any) => void;
  onOpenSurface: (id: any, extra?: any) => void;
};

export function TrainerLockerSection({ accountType, onOpenSurface }: Props) {
  return <LockerQuickChipsRow accountType={accountType} onOpenSurface={onOpenSurface} />;
}
