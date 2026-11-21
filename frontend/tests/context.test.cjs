const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { loader } = require("./load-ts.cjs");
test("tabs route all generated API links and storage to their own context", () => {
  const id = "personal-0123456789abcdef";
  const c = loader({ location: { pathname: `/w/${id}/` } })(
    "src/shared/context.ts",
  );
  assert.equal(c.apiURL("/api/mail/1"), `/w/${id}/api/mail/1`);
  assert.equal(c.contextStorageKey("shown"), id + ":shown");
  const value = c.scopeAPIResponse({
    url: "/api/file/1",
    body: "/api/is-not-a-link",
    files: [{ downloadUrl: "/api/file/2", url: "https://provider.test" }],
  });
  assert.equal(value.url, `/w/${id}/api/file/1`);
  assert.equal(value.body, "/api/is-not-a-link");
  assert.equal(value.files[0].downloadUrl, `/w/${id}/api/file/2`);
  assert.equal(value.files[0].url, "https://provider.test");
});
test("default context keeps previous URLs and browser settings", () => {
  const c = loader({ location: { pathname: "/" } })("src/shared/context.ts");
  assert.equal(c.apiURL("/api/state"), "/api/state");
  assert.equal(c.contextStorageKey("shown"), "shown");
});
