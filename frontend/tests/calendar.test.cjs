const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const vm = require("node:vm");
const m = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("src/features/planner/calendar.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  {
    exports: m.exports,
    require: (name) =>
      require("./load-ts.cjs").load(
        name.endsWith("context")
          ? "src/shared/context.ts"
          : "src/shared/work-rules.ts",
      ),
  },
);
const { eventsForDay, occupiedMinutes } = m.exports;
test("busy time merges overlapping meetings, clips midnight, excludes free events", () => {
  const events = [
    {
      start: "2026-11-07T09:00:00+03:00",
      end: "2026-11-07T11:00:00+03:00",
      busy: true,
    },
    {
      start: "2026-11-07T10:00:00+03:00",
      end: "2026-11-07T12:00:00+03:00",
      busy: true,
    },
    {
      start: "2026-11-06T23:00:00+03:00",
      end: "2026-11-07T01:00:00+03:00",
      busy: true,
    },
    {
      start: "2026-11-07T14:00:00+03:00",
      end: "2026-11-07T17:00:00+03:00",
      busy: false,
    },
  ];
  assert.equal(occupiedMinutes(events, "2026-11-07"), 240);
});
test("all day uses exclusive end and midnight does not occupy next day", () => {
  const events = [
    {
      start: "2026-11-07T00:00:00+03:00",
      end: "2026-11-08T00:00:00+03:00",
      busy: true,
      allDay: true,
    },
  ];
  assert.equal(eventsForDay(events, "2026-11-08").length, 0);
  assert.equal(occupiedMinutes(events, "2026-11-07"), 1440);
});
