/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "src/lib/auth/return-to.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const compiledModule = { exports: {} };
vm.runInNewContext(js, { module: compiledModule, exports: compiledModule.exports, URL });
const { safeReturnTo, loginUrl } = compiledModule.exports;

test("return destinations allow dashboard and profile pages with query parameters", () => {
  assert.equal(safeReturnTo("/dashboard/brands-domains?tab=domains"), "/dashboard/brands-domains?tab=domains");
  assert.equal(safeReturnTo("/profile/security?from=login"), "/profile/security?from=login");
});

test("return destinations reject external, encoded, admin, and auth-loop URLs", () => {
  for (const input of [
    "https://evil.example/", "//evil.example/", "/\\evil.example", "/%2f%2fevil.example",
    "/dashboard%2f..%2fmanage", "/manage-56buzzinbeats-qr-master-admin-page",
    "/login", "/logout", "/register", "/auth/callback", "/dashboard/%5c%5cevil",
  ]) assert.equal(safeReturnTo(input), null, input);
});

test("login destinations are validated and default cleanly", () => {
  assert.equal(loginUrl("/dashboard/pages?x=1"), "/login?next=%2Fdashboard%2Fpages%3Fx%3D1");
  assert.equal(loginUrl("https://evil.example"), "/login");
});

test("auth-aware routes retain required server-side and creator-routing boundaries", () => {
  const proxy = fs.readFileSync(path.join(root, "src/proxy.ts"), "utf8");
  const sessionProxy = fs.readFileSync(path.join(root, "src/lib/supabase/proxy.ts"), "utf8");
  assert.ok(proxy.indexOf("creatorRoute(request)") < proxy.indexOf("updateSession(request)"));
  assert.match(sessionProxy, /supabase\.auth\.getUser\(\)/);
  assert.match(sessionProxy, /Cache-Control.*private, no-store/);
});
