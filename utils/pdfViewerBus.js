let activeRequest = null;
const listeners = new Set();

// opens the global in-app pdf viewer
export function openPdfViewer({ fileUrl, fileName, mimeType, fileType } = {}) {
  if (!fileUrl) return;
  activeRequest = {
    fileUrl,
    fileName: fileName || "Document.pdf",
    mimeType: mimeType || fileType || "",
  };
  for (const listener of listeners) listener(activeRequest);
}

// closes the global in-app pdf viewer
export function closePdfViewer() {
  activeRequest = null;
  for (const listener of listeners) listener(null);
}

// subscribes a host component to viewer requests, replaying a pending request
export function subscribePdfViewer(listener) {
  listeners.add(listener);
  if (activeRequest) listener(activeRequest);
  return () => listeners.delete(listener);
}
