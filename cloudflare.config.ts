// Strudel with pedals: an assets-only Worker serving out/ at strudel.seancoleman.org.
// Deploy: node scripts/publish.mjs && cf deploy ./out
export default {
  worker: {
    name: "strudel",
    compatibilityDate: "2026-12-01",
    domains: ["strudel.seancoleman.org"],
  },
};
