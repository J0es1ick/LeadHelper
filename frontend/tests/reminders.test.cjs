const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  ts = require("typescript"),
  fs = require("node:fs"),
  vm = require("node:vm");
const mod = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("src/app/reminder-model.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  {
    exports: mod.exports,
    require: (name) =>
      require("./load-ts.cjs").load(
        name.endsWith("context")
          ? "src/shared/context.ts"
          : "src/shared/work-rules.ts",
      ),
  },
);
const { dueReminders, reminderPreferences } = mod.exports;
const start = Date.parse("2026-11-10T12:00:00+03:00");
const event = {
  id: "one",
  title: "Созвон",
  start: new Date(start).toISOString(),
  end: new Date(start + 3600000).toISOString(),
  url: "https://example.test/calendar/1",
  allDay: false,
};
const prefs = {
  enabled: true,
  minutes: [15, 5, 2, 0],
  allDay: false,
  allDayTime: "09:00",
};
test("exact thresholds, sleep catchup, empty settings and ended events", () => {
  assert.equal(dueReminders([event], prefs, start - 15 * 60000 - 1).length, 0);
  assert.ok(
    dueReminders([event], prefs, start - 15 * 60000)[0].id.endsWith(":15"),
  );
  assert.ok(
    dueReminders([event], prefs, start - 3 * 60000)[0].id.endsWith(":5"),
  );
  assert.equal(dueReminders([event], prefs, start - 60000).length, 1);
  assert.ok(dueReminders([event], prefs, start - 60000)[0].id.endsWith(":2"));
  assert.ok(dueReminders([event], prefs, start)[0].id.endsWith(":0"));
  assert.equal(dueReminders([event], prefs, start + 60001).length, 0);
  assert.equal(
    dueReminders([event], { ...prefs, enabled: false }, start).length,
    0,
  );
  assert.equal(
    dueReminders([event], { ...prefs, minutes: [] }, start - 60000).length,
    0,
  );
});
test("rescheduled and recurring occurrences have distinct delivery IDs", () => {
  const a = dueReminders([event], prefs, start - 5 * 60000)[0];
  const moved = {
    ...event,
    start: new Date(start + 86400000).toISOString(),
    end: new Date(start + 90000000).toISOString(),
  };
  assert.notEqual(
    a.id,
    dueReminders([moved], prefs, start + 86400000 - 5 * 60000)[0].id,
  );
  assert.equal(a.target, "2026-11-10");
});
test("all-day reminders respect chosen Moscow time and skip midnight", () => {
  const day = {
    ...event,
    allDay: true,
    start: "2026-11-10T00:00:00+03:00",
    end: "2026-11-11T00:00:00+03:00",
  };
  const at = Date.parse("2026-11-10T09:30:00+03:00"),
    settings = { ...prefs, allDay: true, allDayTime: "09:30" };
  assert.equal(dueReminders([day], settings, at - 1).length, 0);
  assert.equal(dueReminders([day], settings, at).length, 1);
  assert.equal(dueReminders([day], settings, at + 3600001).length, 0);
  assert.equal(dueReminders([day], prefs, at).length, 0);
});
test("saved timing values are bounded and deduplicated", () => {
  const p = reminderPreferences({
    enabled: true,
    minutes: [15, 5, 5, -2, 1500, 2.5, "2", 0],
    allDayTime: "29:99",
  });
  assert.equal(JSON.stringify(p.minutes), "[15,5,0]");
  assert.equal(p.allDayTime, "09:00");
});
