const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const vm = require("node:vm");
const m = { exports: {} };
let now = 0;
const clock = { now: () => now };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("src/features/integrations/bitrix-cache.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  { exports: m.exports, Date: clock, require: () => ({}) },
);
const { DialogCache } = m.exports;
test("dialog cache isolates accounts and pages, expires and evicts least-recently-used data", () => {
  now = 0;
  const c = new DialogCache(2, 20000, 100);
  const value = (id) => ({ accountId: "a", items: [{ id }] });
  c.put("a", "1", "", value("one"));
  c.put("a", "2", "", value("two"));
  assert.equal(c.get("b", "1", ""), undefined);
  assert.equal(c.get("a", "1", "older"), undefined);
  assert.equal(c.get("a", "1", "").items[0].id, "one");
  c.put("a", "3", "", value("three"));
  assert.equal(c.get("a", "2", ""), undefined);
  c.put("a", "1", "", { accountId: "b", items: [] });
  assert.equal(c.get("a", "1", "").items[0].id, "one");
  now = 101;
  assert.equal(c.get("a", "1", ""), undefined);
});
test("oversized conversations cannot grow cache indefinitely", () => {
  now = 0;
  const c = new DialogCache(2, 100, 100);
  c.put("a", "1", "", { accountId: "a", items: [{ text: "x".repeat(1000) }] });
  assert.equal(c.get("a", "1", ""), undefined);
});

const { loader } = require("./load-ts.cjs");
function fixture(handler) {
  const requests = [];
  const document = { hidden: false };
  const load = loader({ document, navigator: { onLine: true }, fetch: async (url, init) => {
    const query = new URL(url, "http://localhost").searchParams;
    assert.equal(init.method, "GET");
    assert.equal(query.get("kind"), "messages");
    const request = { id: query.get("id"), cursor: query.get("cursor"), signal: init.signal };
    requests.push(request);
    const body = handler(request);
    return { ok: true, json: () => body };
  } });
  const { DialogCache, warmDialogs } = load("src/features/integrations/bitrix-cache.ts");
  return { cache: new DialogCache(), warmDialogs, requests, document };
}
test("warms recent unread dialogs breadth first and reuses up to 300 messages per dialog", async () => {
  let latest = 420;
  const { cache, warmDialogs, requests, document } = fixture(({ cursor }) => {
    const top = cursor ? Number(cursor) - 1 : latest;
    return { accountId: "a", items: Array.from({ length: 50 }, (_, i) => ({ id: String(top - i) })) };
  });
  const recent = { accountId: "a", items: ["1", "2", "3", "4"].map((id, i) =>
    ({ id, unread: [0, 410, 125, 3][i], messageId: "420" })) };
  const signal = new AbortController().signal;
  await warmDialogs(cache, recent, signal);
  assert.deepEqual(requests.map(r => [r.id, r.cursor]).slice(0, 3), [["2", ""], ["3", ""], ["4", ""]]);
  assert.equal(requests.length, 8);
  await warmDialogs(cache, recent, signal);
  assert.equal(requests.length, 6 + 3 + 1);
  assert.equal(cache.get("a", "2", "171").items[0].id, "121");
  await warmDialogs(cache, recent, signal);
  assert.equal(requests.length, 10);
  recent.items[3].messageId = String(++latest);
  document.hidden = true;
  await warmDialogs(cache, recent, signal);
  assert.equal(requests.length, 10);
  document.hidden = false;
  await warmDialogs(cache, recent, signal);
  assert.equal(requests.length, 11);
  assert.equal(cache.get("a", "4", "").items.at(-1).id, "421");
});
test("opening a warming dialog joins the GET and keeps it alive if prefetch stops", async () => {
  let finish;
  const { cache, requests } = fixture(() => new Promise(resolve => { finish = resolve; }));
  const background = new AbortController();
  const warm = cache.load("a", "7", "", background.signal);
  const opened = cache.load("a", "7", "", new AbortController().signal);
  await Promise.resolve();
  background.abort();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].signal.aborted, false);
  finish({ accountId: "a", items: [{ id: "50" }] });
  await assert.rejects(warm, { name: "AbortError" });
  assert.equal((await opened).items[0].id, "50");
});
test("abandoned and wrong-account responses never populate the history cache", async () => {
  let finish;
  const { cache, requests } = fixture(() => new Promise(resolve => { finish = resolve; }));
  const controller = new AbortController();
  const abandoned = cache.load("a", "7", "", controller.signal);
  await Promise.resolve();
  controller.abort();
  assert.ok(requests[0].signal.aborted);
  finish({ accountId: "a", items: [{ id: "51" }] });
  await assert.rejects(abandoned);
  assert.equal(cache.get("a", "7", ""), undefined);
  const wrong = cache.load("a", "7", "", new AbortController().signal);
  await Promise.resolve();
  finish({ accountId: "b", items: [{ id: "51" }] });
  await assert.rejects(wrong, /учётная запись/i);
  assert.equal(cache.get("b", "7", ""), undefined);
  assert.equal(cache.get("a", "7", ""), undefined);
});
