// Set at build time from the Vercel Git ref, also covering deployment aliases.
export const staging = process.env.NEXT_PUBLIC_BB_STAGING === "yes";

export const stagingSubdomains = staging &&
  process.env.NEXT_PUBLIC_SUPABASE_URL === "https://jlpmmjnnfkglnwyxikxf.supabase.co";
