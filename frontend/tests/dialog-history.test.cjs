const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const moduleValue = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("src/features/integrations/dialog-history.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  { exports: moduleValue.exports },
);
const {
  historyPage,
  initialHistory,
  olderHistory,
  newerHistory,
  historyData,
  HISTORY_PAGES,
} = moduleValue.exports;
const page = (start, end) => ({
  accountId: "test",
  items: Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => ({
    id: String(start + i),
    text: "Message",
    date: "2026-11-16T12:00:00Z",
  })),
});

test("short pages continue until an empty response and repeated boundaries cannot loop", () => {
  const first = historyPage(page(20000001, 20000007));
  assert.equal(first.next, "20000001");
  const empty = olderHistory(
    initialHistory(first),
    historyPage(page(1, 0), "20000001"),
  );
  assert.equal(historyData(empty).next, undefined);
  assert.equal(historyData(empty).items.length, 7);
  assert.throws(() => historyPage(page(7, 10), "7"), /История/);
  assert.throws(() => historyPage({ items: [{ id: "invalid" }] }), /границу/);
});
test("long history is bounded and traversable in both directions without losing messages", () => {
  let h = initialHistory(historyPage(page(951, 1000)));
  for (let end = 950; end > 0; end -= 50) {
    h = olderHistory(h, historyPage(page(end - 49, end), String(end + 1)));
    const data = historyData(h);
    assert.ok(data.items.length <= HISTORY_PAGES * 50);
    assert.equal(data.items[0].id, String(end - 49));
    assert.equal(new Set(data.items.map((m) => m.id)).size, data.items.length);
  }
  h = olderHistory(h, historyPage({ items: [] }, "1"));
  assert.equal(historyData(h).next, undefined);
  while (h.newer.length) {
    const cursor = h.newer.at(-1);
    const end = cursor ? Number(cursor) - 1 : 1000;
    h = newerHistory(
      h,
      cursor ? historyPage(page(end - 49, end), cursor) : h.first,
    );
    assert.ok(historyData(h).items.length <= HISTORY_PAGES * 50);
  }
  const data = historyData(h);
  assert.equal(data.items.at(-1).id, "1000");
  assert.equal(data.next, "701");
  assert.equal(data.items.length, 300);
});
test("unread overflow, duplicate IDs and clock skew cannot skip the continuation", () => {
  const raw = page(1, 100);
  raw.items.reverse();
  raw.items.push(raw.items[0]);
  const normalized = historyPage(raw);
  assert.equal(normalized.items.length, 50);
  assert.equal(normalized.next, "51");
  assert.equal(normalized.items.at(-1).id, "100");
  const older = historyPage(page(1, 70), "51");
  assert.equal(older.items.length, 50);
  assert.equal(older.next, "1");
});
