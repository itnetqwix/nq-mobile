/**
 * Minimal PDF.js HTML viewer for WebView (Android + iOS).
 * `mode: "inject"` waits for RN to call window.__nqLoadPdfBase64(b64).
 */

export type PdfJsViewerMode = "file" | "inject";

export function buildPdfJsViewerHtml(
  pdfFileNameOrMode: string,
  mode: PdfJsViewerMode = "file"
): string {
  const injectMode = mode === "inject" || pdfFileNameOrMode === "__inject__";
  const name = JSON.stringify(String(pdfFileNameOrMode || "document.pdf"));

  const loadScript = injectMode
    ? `
      window.__nqLoadPdfBase64 = function (b64) {
        try {
          var bin = atob(b64);
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          renderPdfData(bytes);
        } catch (err) {
          fail("inject");
        }
      };
      post("shell-ready");
    `
    : `
      pdfjsLib.getDocument(${name}).promise.then(function (pdf) {
        return renderPdfDoc(pdf);
      }).catch(function (err) {
        fail(err && err.message ? err.message : "load");
      });
    `;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=4" />
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
  <style>
    html, body { margin: 0; padding: 0; background: #111; color: #eee; font-family: -apple-system, sans-serif; }
    #status { padding: 16px; text-align: center; }
    #pages { padding: 8px 0 24px; }
    canvas { display: block; width: 100%; height: auto; margin: 0 auto 10px; background: #fff; }
  </style>
</head>
<body>
  <div id="status">Loading PDF…</div>
  <div id="pages"></div>
  <script>
    (function () {
      var statusEl = document.getElementById("status");
      var pagesEl = document.getElementById("pages");
      function post(msg) {
        try {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(String(msg));
          }
        } catch (_) {}
      }
      function fail(msg) {
        statusEl.style.display = "block";
        statusEl.textContent = "Could not render PDF. Use Open / Share.";
        post("error:" + msg);
      }
      function renderPdfDoc(pdf) {
        statusEl.style.display = "none";
        var i = 1;
        function next() {
          if (i > pdf.numPages) {
            post("ready");
            return;
          }
          return pdf.getPage(i).then(function (page) {
            var base = page.getViewport({ scale: 1 });
            var fit = Math.max(0.8, Math.min(2.2, (window.innerWidth || 360) / base.width));
            var dpr = Math.min(2, window.devicePixelRatio || 1);
            var viewport = page.getViewport({ scale: fit * dpr });
            var canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            pagesEl.appendChild(canvas);
            return page
              .render({ canvasContext: canvas.getContext("2d"), viewport: viewport })
              .promise.then(function () {
                i += 1;
                return next();
              });
          });
        }
        return next();
      }
      function renderPdfData(bytes) {
        return pdfjsLib.getDocument({ data: bytes }).promise.then(renderPdfDoc).catch(function (err) {
          fail(err && err.message ? err.message : "load");
        });
      }
      if (!window.pdfjsLib) {
        fail("pdfjs");
        return;
      }
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      ${loadScript}
    })();
  </script>
</body>
</html>`;
}
