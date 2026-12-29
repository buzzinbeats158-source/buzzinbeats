// Bundle with esbuild --platform=node --bundle --jsx=automatic --outfile=/tmp/matrix.cjs
import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import PageTemplate from "../src/components/PageTemplate";
import { TemplateThumbnail } from "../src/components/TemplateDemo";
import { initial, validate } from "../src/lib/builder";
import { defaults } from "../src/lib/templates";
const image =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="olive"/></svg>',
  );
const matrix = [];
for (const [count, n] of [
  [1, 0],
  [3, 0],
  [20, 4],
  [0, 5],
  [3, 2],
  [1, 3],
]) {
  const long = count === 20;
  const title = long ? "A".repeat(180) : "Field journal";
  const products = Array.from({ length: count }, (_, id) => ({
    id,
    title,
    description: "<ul><li>" + title + "</li><li>Dot grid</li></ul>",
    image_path: long || n === 3 ? null : image,
    show_price: false,
    starting_price: 999,
    currency_symbol: "$",
    link: ["https://example.org"],
    store_platform: [],
  }));
  const links = Array.from({ length: n }, (_, id) => ({
    id,
    title,
    description: title,
    image_path: n === 3 ? null : image,
    button_text: "Open",
    open_in_new_tab: true,
  }));
  const brand = {
    name: long ? title : "Field Studio",
    enabled: true,
    hidden: [],
    logo: n ? undefined : image,
    cover: n ? undefined : image,
    email: n ? "mail@example.org" : undefined,
    phone: long ? "+14155550123" : undefined,
    social: n
      ? [
          {
            id: 1,
            label: null,
            platform: "instagram",
            icon: null,
            url: "https://instagram.com",
          },
        ]
      : [],
  };
  const d = initial("Field notes", "", [products, links], null);
  const before = JSON.stringify({ d, products, links, brand });
  for (const { id } of defaults) {
    const design = { ...d, template: id };
    validate(design);
    const html = renderToStaticMarkup(
      <PageTemplate
        d={design}
        brand={brand}
        products={products}
        links={links}
      />,
    );
    assert.equal(JSON.stringify({ d, products, links, brand }), before);
    assert.deepEqual(
      [...html.matchAll(/href="\/product\/track\/(\d+)\/0"/g)].map(
        (x) => +x[1],
      ),
      products.map((x) => x.id),
    );
    assert.deepEqual(
      [...html.matchAll(/href="\/redirect-link\/track\/(\d+)"/g)].map(
        (x) => +x[1],
      ),
      links.map((x) => x.id),
    );
    assert(!html.includes("$999"));
    assert.equal(html.match(/<footer/g)?.length, 1);
    assert(html.includes("Report Page") && html.includes("Share this page"));
    assert.equal(html.split("Affiliate disclosure").length - 1, count ? 2 : 0);
    if (count) assert(html.indexOf("Affiliate disclosure") < html.indexOf("/product/track/"));
    matrix.push(html);
  }
}
writeFileSync("/tmp/matrix.json", JSON.stringify(matrix));
writeFileSync(
  "/tmp/thumbs.html",
  defaults
    .map((x) => renderToStaticMarkup(<TemplateThumbnail item={x} />))
    .join(""),
);

const product = {
  id: 45,
  title: "Day bag",
  image_path: null,
  description: null,
  starting_price: 42,
  currency_symbol: "£",
  show_price: true,
  link: ["https://example.org", "https://example.net"],
  store_platform: ["A", "B"],
};
const hidden = { ...product, id: 26 };
const page = initial("Travel notes", "", [[product, hidden], []], null);
page.blocks[1].hidden = true;
page.blocks.reverse();
page.seo = "Travel archive";
const snapshot = structuredClone(page);
for (const { id } of defaults) {
  const markup = renderToStaticMarkup(
    <PageTemplate
      d={{ ...page, template: id }}
      products={[product, hidden]}
      links={[]}
    />,
  );
  assert(markup.includes("£42.00"));
  assert(markup.includes("/product/track/45/1"));
  assert(!markup.includes("/product/track/26/"));
  assert.deepEqual(page, snapshot);
}
assert.throws(() => validate({ ...page, template: "unknown" as never }));

import { TemplateDemo } from "../src/components/TemplateDemo";
const comparisons = defaults.map(({ id }) => {
  const html = renderToStaticMarkup(<TemplateDemo id={id} />);
  assert.deepEqual(
    [...html.matchAll(/src="\/template-demo\/([a-z]+)\.webp"/g)].map(
      (x) => x[1],
    ),
    ["mug", "headphones", "watch", "shoe"],
  );
  assert(
    html.includes('aria-label="Social media"') &&
      html.includes('aria-label="Contact"'),
  );
  return html;
});
writeFileSync("/tmp/comparisons.html", comparisons.join(""));

import { landingBrand } from "../src/lib/brand";
const bad = landingBrand({
  enabled:true, hidden:[], name:"Studio", phone:"123", whatsapp:"bad",
  email:"invalid", maps:"javascript:bad", website:"https://",
  social:[{id:1,platform:"instagram",url:"https://",icon:null,label:null}]
});
const preferences = {share:false,footerName:false,contact:true,social:true};
const draft = JSON.parse(JSON.stringify({...page,brand:preferences,template:"signature"}));
validate(draft);
const sanitized=renderToStaticMarkup(<PageTemplate d={draft} products={[product]} links={[]} brand={bad}/>);
assert(!sanitized.includes('aria-label="Social media"'));
assert(!sanitized.includes('aria-label="Contact"'));
assert(!sanitized.split("<footer")[1].includes("Studio"));
assert(!sanitized.includes("Share this page"));
assert(sanitized.includes("Powered by") && sanitized.includes("Affiliate disclosure"));
