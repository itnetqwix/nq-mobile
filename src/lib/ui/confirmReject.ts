import { Alert } from "react-native";

/** "Are you sure?" before anything is rejected. Native, so it also shows above modals. */
export function confirmReject(opts: {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
}): void {
  Alert.alert(opts.title, opts.body, [
    { text: opts.cancelLabel, style: "cancel" },
    { text: opts.confirmLabel, style: "destructive", onPress: opts.onConfirm },
  ]);
}
