import React from "react";
import { LockerQuickChipsRow } from "./LockerQuickChipsRow";

type Props = {
  accountType: string | null;
  onOpenFeature: (id: any, extra?: any) => void;
  onOpenSurface: (id: any, extra?: any) => void;
};

export function LockerHub({ accountType, onOpenSurface }: Props) {
  return <LockerQuickChipsRow accountType={accountType} onOpenSurface={onOpenSurface} />;
}
