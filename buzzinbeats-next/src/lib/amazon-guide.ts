export function amazonGuide(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const video =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1)
        : [
              "www.youtube.com",
              "youtube.com",
              "m.youtube.com",
              "music.youtube.com",
            ].includes(url.hostname)
          ? url.pathname === "/watch"
            ? url.searchParams.get("v")
            : url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1]
          : null;
    return video && /^[a-zA-Z0-9_-]{11}$/.test(video) ? url.href : null;
  } catch {
    return null;
  }
}
