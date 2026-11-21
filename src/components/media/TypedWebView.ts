import type { ComponentProps, ComponentType, Ref } from "react";
import { WebView } from "react-native-webview";

/**
 * react-native-webview 14 no longer exports a class type and its `WebViewProps`
 * omit `ref`, although the component still forwards a ref exposing these methods
 * at runtime. Type that contract here once instead of casting at every call site.
 */
export type WebViewHandle = {
  injectJavaScript: (script: string) => void;
  reload: () => void;
  goBack: () => void;
  goForward: () => void;
  stopLoading: () => void;
};

export const TypedWebView = WebView as unknown as ComponentType<
  ComponentProps<typeof WebView> & { ref?: Ref<WebViewHandle> }
>;
