const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { loader } = require("./load-ts.cjs");
test("workspace dates and availability respect local week, holidays and absences", () => {
  const load = loader(),
    r = load("src/shared/work-rules.ts");
  r.configureWorkRules({
    ...r.defaultWorkRules,
    timezone: "America/New_York",
    weekStart: 0,
    holidays: ["2026-11-17"],
  });
  const api = load("src/shared/api.ts");
  assert.equal(api.dateKey(new Date("2026-11-16T01:00:00Z")), "2026-11-15");
  assert.equal(api.weekStart("2026-11-16"), "2026-11-15");
  assert.equal(
    r.availableHours(
      { capacity: 40, absences: [{ from: "2026-11-18", to: "2026-11-19" }] },
      "2026-11-16",
      "2026-11-22",
    ),
    16,
  );
});
test("calendar boundaries span 23 and 25 hours at daylight saving transitions", () => {
  const load = loader(),
    r = load("src/shared/work-rules.ts");
  r.configureWorkRules({ ...r.defaultWorkRules, timezone: "America/New_York" });
  const c = load("src/features/planner/calendar.ts");
  const spring = c.dayBounds("2026-03-08"),
    fall = c.dayBounds("2026-11-01");
  assert.equal((spring[1] - spring[0]) / 3600000, 23);
  assert.equal((fall[1] - fall[0]) / 3600000, 25);
  assert.equal(
    r.zonedTime("2026-03-08", 9).toISOString(),
    "2026-03-08T13:00:00.000Z",
  );
  assert.throws(() => r.zonedTime("2026-03-08", 2, 30), /не существует/);
});
