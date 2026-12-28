export const LAYOUTS = [
  { social: "Circular", contact: "Horizontal", top: [11, 10, 12, 7, 13], bottom: [14], share: "footer",
    profile: "Centered", key: "classic_grid", label: "Classic Grid", icon: "grid_view", description: "A clean 4-column grid layout focusing equally on all products with premium square thumbnails." },
  { social: "Rounded", contact: "Vertical", top: [11, 10, 12, 13], bottom: [7, 14], share: "header",
    profile: "Left", key: "comparison_table", label: "Comparison Table", icon: "table_rows", description: "A side-by-side comparison of products in a clean, vertical column layout for easy scanning." },
  { social: "Buttons", contact: "Icons", top: [11, 10, 12, 7], bottom: [13, 14], share: "header",
    profile: "Hero", key: "hero_grid", label: "Hero Grid", icon: "dashboard", description: "Highlight one featured product in a hero style while showing others in a clean grid below." },
  { social: "Minimal", contact: "Horizontal", top: [11, 10, 12, 13, 7], bottom: [14], share: "footer",
    profile: "Horizontal", key: "side_by_side_rows", label: "Side-by-Side Rows", icon: "view_list", description: "Clear horizontal rows stacked vertically. Ideal for detailed descriptions and list viewing." },
  { social: "Cards", contact: "Card", top: [11, 10, 12, 7], bottom: [14, 13], share: "footer",
    profile: "Overlap", key: "side_by_side_rows_refined", label: "Side-by-Side Rows Refined", icon: "view_agenda", description: "A refined version of rows with increased white space and improved typography." },
  { social: "Grid", contact: "Icons", top: [11, 10, 7, 12, 13], bottom: [14], share: "header",
    profile: "Minimal", key: "tabbed_marketplace", label: "Tabbed Marketplace", icon: "apps", description: "Interactive marketplace-style cards with quick marketplace switching tabs." },
] as const;

export type LandingLayout = typeof LAYOUTS[number]["key"];

export function landingPreset(layout: typeof LAYOUTS[number], brand?: import("./brand").Pref) {
  return {
    landingLayout: layout.key,
    showcaseLayout: undefined,
    brand: { ...brand, layouts: { ...brand?.layouts, 7: layout.social, 10: layout.profile, 13: layout.contact } },
  };
}
