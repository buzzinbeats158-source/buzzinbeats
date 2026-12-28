import { NextResponse } from "next/server";

// Older editor tabs can still submit this route.
export async function POST() {
  return NextResponse.json(
    { success: false, error: "ASIN import is unavailable. Paste your affiliate link and enter the product details manually." },
    { status: 503 },
  );
}
