/** Shared by the automatic blob download and direct PNG/SVG downloads. */
export function qrFilename(pageNumber: string, title: string, format: string) {
  const safeTitle = title.normalize("NFC")
    .replace(/[<>:"/\\|?*\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, " ")
    .replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return `${pageNumber} - ${safeTitle || "Page"}.${format === "svg" ? "svg" : "png"}`;
}

export function qrAttachment(filename: string) {
  const fallback = filename.replace(/[^a-zA-Z0-9_. -]/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, ch =>
    "%" + ch.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
