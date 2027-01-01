import { resolve4 } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { publicAddress } from "../src/lib/public-address.mjs";
export async function check(raw) {
  try {
    let url = new URL(raw);
    const signal = AbortSignal.timeout(8000);
    for (let hop = 0; hop <= 5; hop++) {
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.port ||
        url.username ||
        url.password
      )
        return 0;
      if (!url.hostname.includes(".") || /^[0-9.]+$/.test(url.hostname))
        return 0;
      const addresses = await Promise.race([
        resolve4(url.hostname),
        new Promise((_, reject) =>
          signal.addEventListener("abort", reject, { once: true }),
        ),
      ]);
      const address = addresses.find(publicAddress);
      if (!address) return 0;
      const client = url.protocol === "https:" ? https : http;
      // Pin each connection to the validated address, including after redirects.
      const response = await new Promise((resolve, reject) => {
        const request = client.get(
          url,
          {
            signal,
            agent: false,
            family: 4,
            autoSelectFamily: false,
            lookup: (_, options, done) => done(null, address, 4),
            headers: {
              Range: "bytes=0-511",
              "User-Agent": "BuzzinBeats-LinkMonitor/1.0",
            },
          },
          resolve,
        );
        request.on("error", reject);
      });
      response.destroy();
      const code = response.statusCode;
      if (
        ![301, 302, 303, 307, 308].includes(code) ||
        !response.headers.location
      )
        return { code, redirected: hop > 0 };
      url = new URL(response.headers.location, url);
    }
  } catch {
    // DNS, transport and timeout failures are inconclusive.
  }
  return 0;
}

export function links(raw) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [raw];
  }
}

export function classify({ code, redirected } = {}, previous = {}) {
  const missing = code === 404 || code === 410;
  const status =
    code >= 200 && code < 300
      ? redirected
        ? "redirected"
        : "healthy"
      : code === 401 || code === 403
        ? "access restricted"
        : missing && [404, 410].includes(previous.code)
          ? "broken"
          : code === 429
            ? "rate limited"
            : code >= 500 && code < 600
              ? "temporary issue"
              : "unverified";
  return { code: code || null, status };
}
export const good = (s) => ["healthy", "redirected"].includes(s);
export const priority = [
  "broken",
  "access restricted",
  "rate limited",
  "temporary issue",
  "unverified",
  "redirected",
  "healthy",
];
