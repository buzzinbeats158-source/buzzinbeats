// URL parsing only. Visitor destinations are never fetched by this helper.
export function listingUrl(value:string) {
  const url=new URL(value);
  if(!["http:","https:"].includes(url.protocol) || url.username || url.password || url.href.length>4096)
    throw Error("Use an HTTP or HTTPS address without sign-in details.");
  return url;
}

export function suggestLink(value:string){
  const url=listingUrl(value);
  const site=url.hostname.replace(/^www\./,"");
  const [path]=url.pathname.split("/").filter(Boolean);
  if(path && /^(instagram\.com|x\.com|facebook\.com|youtube\.com|tiktok\.com|threads\.net)$/.test(site) && /^@?[\w.-]+$/.test(path))
    return (site.split(".")[0]+" · "+path).slice(0,50);
  return site.slice(0,50);
}
