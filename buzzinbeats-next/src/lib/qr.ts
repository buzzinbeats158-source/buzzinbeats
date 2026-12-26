import "server-only";
import QRCode from "qrcode";
import { Jimp } from "jimp";

/**
 * Mirrors Laravel PageController::downloadQrCode()/previewQrCode()
 * (simplesoftwareio/simple-qrcode): error correction level H, optional
 * hex foreground color, optional center-logo merge at a 0.22 size ratio.
 * Generated in-memory per request, never persisted — same as the
 * Laravel behavior (see migration plan section 9).
 */

type QrOptions = {
  colorHex?: string | null; // e.g. "#1a2b3c"
  logoBuffer?: Buffer | null;
};

export async function generateQrPng(url: string, { colorHex, logoBuffer }: QrOptions = {}) {
  const size = 1000;
  const qrBuffer = await QRCode.toBuffer(url, {
    type: "png",
    width: size,
    errorCorrectionLevel: "H",
    color: {
      dark: normalizeHex(colorHex) ?? "#000000ff",
      light: "#ffffffff",
    },
  });

  if (!logoBuffer) return qrBuffer;

  // 0.22 ratio, centered — matches simple-qrcode's merge(logoPath, 0.22, true)
  const logoSize = Math.round(size * 0.22);
  const [qrImage, logoImage] = await Promise.all([Jimp.fromBuffer(qrBuffer), Jimp.fromBuffer(logoBuffer)]);
  logoImage.resize({ w: logoSize, h: logoSize });
  qrImage.composite(logoImage, (size - logoSize) / 2, (size - logoSize) / 2);

  return qrImage.getBuffer("image/png");
}

export async function generateQrSvg(url: string, { colorHex, logoBuffer }: QrOptions = {}) {
  const svg = await QRCode.toString(url, {
    type: "svg",
    width: 500,
    errorCorrectionLevel: "H",
    color: {
      dark: normalizeHex(colorHex) ?? "#000000ff",
      light: "#ffffffff",
    },
  });
  if (!logoBuffer) return svg;
  const logo = await Jimp.fromBuffer(logoBuffer);
  logo.resize({ w: 160, h: 160 });
  const bytes = await logo.getBuffer("image/png");
  return svg.replace(
    "</svg>",
    `<image x="40%" y="40%" width="20%" height="20%" href="data:image/png;base64,${bytes.toString("base64")}"/></svg>`,
  );
}

function normalizeHex(hex?: string | null) {
  if (!hex) return null;
  const clean = hex.startsWith("#") ? hex : `#${hex}`;
  if (!/^#[a-f0-9]{6}$/i.test(clean)) return null;
  const channels = [1, 3, 5].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const luminance = channels.reduce(
    (sum, c, i) => sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4),
    0,
  );
  return luminance > 0.18 ? "#000000ff" : clean + "ff"; // qrcode lib wants #RRGGBBAA
}
