/** One hung request must not leave every later sign-in waiting behind it until an app restart. */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("react-native", () => require("../../features/auth/__tests__/support/rn").reactNative());
jest.mock("react-native-webview", () => ({
  WebView: require("../../features/auth/__tests__/support/rn").host("WebView"),
}));
jest.mock("../../config/env", () => ({ API_BASE_URL: "https://api.test" }));

import { iosWebViewFetch, IosWebViewFetchHost } from "../iosWebViewFetch";

const flush = () => act(async () => void (await jest.advanceTimersByTimeAsync(1)));

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("runs the next request after one times out", async () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(IosWebViewFetchHost));
  });
  const webViews = () => tree.root.findAll((n) => (n.type as unknown) === "WebView");

  const hung = iosWebViewFetch({ url: "https://api.test/auth/login", timeoutMs: 1000 });
  const hungError = hung.catch((e: Error) => e.message);
  await flush();
  expect(webViews()).toHaveLength(1);
  await act(async () => void (await jest.advanceTimersByTimeAsync(1000)));
  await expect(hungError).resolves.toBe("WebView fetch timed out after 1000ms");

  const next = iosWebViewFetch({ url: "https://api.test/auth/login", timeoutMs: 1000 });
  await flush();
  expect(webViews()).toHaveLength(1);
  const html = String(webViews()[0].props.source.html);
  const id = /wv-\d+/.exec(html)![0];
  expect(id).toBe("wv-2");
  act(() => {
    webViews()[0].props.onMessage({
      nativeEvent: { data: JSON.stringify({ id, ok: true, status: 200, text: "{}" }) },
    });
  });
  await expect(next).resolves.toEqual({ status: 200, text: "{}" });
});
