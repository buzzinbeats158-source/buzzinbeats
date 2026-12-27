import "server-only";
type ItemInfo = {
  title: string;
  image: string | null;
  description: string;
  price: number | null;
  currency: string;
};

let token = "";
let expiry = 0;

async function authorize() {
  const client_id = process.env.AMAZON_CREATORS_ID;
  const client_secret = process.env.AMAZON_CREATORS_SECRET;
  if (!client_id || !client_secret) throw new Error("Amazon India Creators API credentials are missing.");
  if (Date.now() < expiry) return token;

  const response = await fetch("https://api.amazon.co.uk/auth/o2/token", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id, client_secret, grant_type: "client_credentials", scope: "creatorsapi::default" }),
  });
  const auth = await response.json();
  if (!response.ok || !auth.access_token) throw new Error("Amazon authentication failed. Check the India version 3.2 credentials.");
  token = auth.access_token;
  expiry = Date.now() + (Number(auth.expires_in) - 60) * 1000;
  return token;
}

export async function getItemInfo(asin: string, partnerTag: string): Promise<{ data: ItemInfo | null; error: string | null }> {
  try {
    const res = await fetch("https://creatorsapi.amazon/catalog/v1/getItems", {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${await authorize()}`,
        "Content-Type": "application/json",
        "x-marketplace": "www.amazon.in",
      },
      body: JSON.stringify({
        itemIds: [asin],
        partnerTag,
        marketplace: "www.amazon.in",
        resources: ["itemInfo.title", "itemInfo.features", "images.primary.large", "offersV2.listings.price"],
      }),
    });
    if (res.status === 401) expiry = 0;
    if (res.status === 400) {
      const problem = await res.json().catch(() => null);
      if (Array.isArray(problem?.fieldList) && problem.fieldList.some((field: {name?: string}) => field?.name === "partnerTag")) {
        return { data: null, error: "Amazon rejected the saved Store ID (India tracking ID). Your Creators API credentials are accepted, but this tracking ID must belong to the same Amazon Associates account and India marketplace. Update it in Settings, then retry." };
      }
    }
    if (!res.ok) return { data: null, error: `Amazon Creators API lookup failed (HTTP ${res.status}).` };

    const result = await res.json();
    const item = result.itemsResult?.items?.[0];
    const money = item?.offersV2?.listings?.[0]?.price?.money;
    if (!item) return { data: null, error: "No item found for this ASIN." };

    return {
      data: {
        title: item.itemInfo?.title?.displayValue ?? "No Title",
        image: item.images?.primary?.large?.url ?? null,
        description: item.itemInfo?.features?.displayValues?.join("\n") ?? "No description available",
        price: money?.amount ?? null,
        currency: money?.currency ?? "INR",
      },
      error: null,
    };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Failed to connect to Amazon Creators API." };
  }
}
