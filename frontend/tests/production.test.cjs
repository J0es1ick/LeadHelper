const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const model = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("src/features/production/model.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  { exports: model },
);

test("plan uses frozen bills, subtracts only actual consumption and nets incoming orders", () => {
  const part = { id: "cable", unit: "м", opening: 3000 };
  const lines = (amount) => [{ partId: part.id, amount }];
  const active = {
    id: "A",
    deviceId: "station",
    status: "active",
    date: "2026-12-10",
    snapshot: { lines: lines(1250) },
    quantity: 3,
    completed: 2,
  };
  const planned = {
    id: "B",
    deviceId: "station",
    status: "planned",
    date: "2026-12-12",
    quantity: 2,
    completed: 0,
  };
  const board = {
    devices: [{ id: "station", lines: lines(2000) }],
    parts: [part],
    orders: [active, planned, { ...planned, id: "C", status: "cancelled" }],
    receipts: [
      { status: "received", lines: lines(750) },
      { status: "expected", lines: lines(3000) },
      { status: "cancelled", lines: lines(50000) },
    ],
    shipments: [
      { orderId: "A", status: "sent", quantity: 1 },
      { orderId: "A", status: "planned", quantity: 1 },
    ],
  };
  const inv = model.inventory(board);
  const position = inv.parts.get(part.id);
  assert.equal(position.stock, 1250);
  assert.equal(position.needed, 5250);
  assert.equal(position.missing, 4000);
  assert.equal(position.buy, 1000);
  assert.equal(inv.openOrders.length, 2);
  assert.equal(inv.ready, 1);
  assert.equal(inv.orders.get("A").reserved, 1);
  board.receipts[1].status = "received";
  const updated = model.inventory(board).parts.get(part.id);
  assert.equal(updated.stock, 4250);
  assert.equal(updated.expected, 0);
  assert.equal(updated.buy, 1000);
});

const catalog = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("src/features/production/catalog.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  { exports: catalog, URL, require: () => ({}) },
);
function source(title, rows) {
  return {
    title,
    tables: [rows],
    url: "https://example.test/pages/" + encodeURIComponent(title),
  };
}
test("Confluence combines product matrices with warehouse rows without creating stock movements", () => {
  const warehouse = source("Оборудование", [
    ["Артикул", "Комплектация", "Наименование"],
    [
      "S1",
      "Кабель\nОпора",
      "Измеритель ВГХ Garpix 3D Scan Small без подсветки",
    ],
    ["S2", "", "Garpix 3D Scan Small с подсветкой"],
    ["U", "", "Garpix 3D Scan Unibox"],
    ["B", "", "Контейнер сетчатый"],
    ["", "", "Мобильная тележка для 3D Scan Small."],
  ]);
  const matrix = source("Сравнение характеристик моделей 3D Scan", [
    [
      "Характеристики",
      "Small Advanced",
      "Small Advanced с подсветкой",
      "Unibox (архивное устройство)",
    ],
    ["Опции", "Нет", "Подсветка", "Нет"],
  ]);
  const rows = catalog.parseCatalog([matrix, warehouse, warehouse]);
  assert.equal(rows.length, 5);
  assert.equal(rows.filter((r) => r.extra).length, 3);
  const a = rows.find((r) => r.device.code === "S1").device;
  assert.equal(a.version, "Advanced");
  assert.match(a.notes, /Опции · Нет/);
  assert.match(a.notes, /Кабель\nОпора/);
  assert.equal(a.lines.length, 0);
  assert.equal(a.notes.match(/https:/g).length, 2);
  assert.match(
    rows.find((r) => r.device.code === "S2").device.notes,
    /Опции · Подсветка/,
  );
  const alone = catalog.parseCatalog([matrix]);
  assert.equal(catalog.sameDevice(alone[0].device, a), true);
  assert.equal(catalog.sameDevice(alone[1].device, a), false);
  assert.equal(
    catalog.sameDevice(a, { ...a, code: "NEW", name: "Правка вручную" }),
    true,
  );
  assert.equal(
    catalog.sameDevice(a, { ...a, name: "Правка", notes: "Своё описание" }),
    true,
  );
});
test("Confluence uses the current Visioner version and retains separate Gate variants", () => {
  const devices = catalog.parseCatalog([
    source("Версии и конфигурации Visioner", [
      ["Версия", "Статус"],
      ["Visioner 2.1", "В разработке"],
      ["Visioner 2.0", "Текущая"],
    ]),
    source("Технические характеристики Gate", [
      ["Характеристика", "Stream", "Desktop"],
      ["Цвет", "Белый", "Серый"],
    ]),
    source("Заказчик — монтаж Visioner", []),
  ]);
  assert.equal(devices.length, 3);
  assert.equal(devices[0].device.version, "2.0");
  assert.match(devices[0].device.notes, /В разработке/);
  assert.equal(catalog.familyOf("Garpix 3D Scan Gate"), "gate");
  assert.equal(catalog.familyOf("MiniGate"), "gate");
  assert.equal(catalog.familyOf("Garpix Storage"), "storage");
  assert.match(devices[2].device.notes, /Серый/);
});
test("Confluence references accept the dashboard, content IDs and readable URLs", () => {
  const parse = catalog.catalogReference;
  assert.equal(parse("https://example.test/index.action#all-updates").id, "");
  assert.equal(
    parse("https://example.test/pages/viewpage.action?pageId=123").id,
    "123",
  );
  assert.equal(parse("456").id, "456");
  const pretty = parse("https://example.test/display/D/3D+Scan");
  assert.equal(pretty.space, "D");
  assert.equal(pretty.title, "3D Scan");
  assert.throws(() => parse("https://example.test/not-a-page"));
  assert.throws(() => parse("file:///pages/456"));
});
test("stock view separates finished, reserved and shipped units without counting line tasks as deliveries", () => {
  const board = {
    devices: [{ id: "d", name: "Терминал", lines: [] }],
    parts: [],
    receipts: [],
    tasks: [{ orderId: "o", quantity: 5, status: "finished" }],
    orders: [
      { id: "o", deviceId: "d", completed: 5, status: "done", quantity: 5 },
    ],
    shipments: [
      { orderId: "o", quantity: 2, status: "sent" },
      { orderId: "o", quantity: 1, status: "planned" },
      { orderId: "o", quantity: 3, status: "cancelled" },
    ],
  };
  const result = model.inventory(board);
  assert.equal(result.ready, 3);
  assert.equal(result.finished[0].onHand, 3);
  assert.equal(result.finished[0].free, 2);
  assert.equal(result.finished[0].reserved, 1);
  board.shipments[0].status = "delivered";
  assert.equal(model.inventory(board).ready, 3);
});

test("task assignments use a list per selected line, including an explicit empty list", () => {
  assert.deepEqual([...model.taskAssignees({ owner: "Мария" })], ["Мария"]);
  assert.deepEqual(
    [...model.taskAssignees({ owner: "Иван", assignees: ["Иван", "Егор"] })],
    ["Иван", "Егор"],
  );
  const plan = model.taskPlan(["Резка", "Гибка", "Сборка"], {
    Резка: ["Ирина", "Сергей"],
    Покраска: ["Не участвует"],
    Гибка: [],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), {
    generate: ["Резка", "Гибка", "Сборка"],
    lineAssignees: { Резка: ["Ирина", "Сергей"], Гибка: [] },
  });
});

test("shared operations count once and line load uses unfinished units", () => {
  const t = {
    line: "Сварка",
    date: "2026-12-10",
    status: "active",
    quantity: 7,
    completed: 3,
    assignees: ["А", "Б"],
  };
  const welding = model
    .workload(
      [
        t,
        { ...t, status: "finished" },
        { ...t, status: "cancelled" },
        { ...t, assignees: [], status: "paused", completed: 2 },
      ],
      "2026-12-13",
    )
    .find((l) => l.line === "Сварка");
  assert.equal(welding.total, 2);
  assert.equal(welding.quantity, 9);
  assert.equal(welding.overdue, 2);
  assert.equal(welding.unassigned, 1);
  assert.deepEqual([...welding.volume], [4, 0, 5]);
  assert.equal(model.taskDone({ quantity: 10, status: "finished" }), 10);
});

test("stock audit reconciles frozen norms, usage outside the bill, actual returns and output corrections", () => {
  const screw = { id: "screw", unit: "шт", opening: 16000 },
    extra = { id: "wire", unit: "м", opening: 1250 };
  const line = (n, id = "screw") => ({ partId: id, amount: n });
  const device = { id: "D", name: "D", lines: [line(10000)] };
  const order = {
    id: "A",
    deviceId: "D",
    quantity: 4,
    completed: 2,
    status: "active",
    snapshot: { lines: [line(4000)] },
  };
  const release = { kind: "orders", id: "A", deviceId: "D" };
  const adjustment = { kind: "adjustments", id: "screw", orderId: "A" };
  const board = {
    parts: [screw, extra],
    devices: [device],
    orders: [order],
    receipts: [],
    shipments: [{ orderId: "A", quantity: 1, status: "sent" }],
    movements: [
      { kind: "parts", id: "screw", lines: [line(16000)] },
      { ...release, quantity: 1, lines: [line(-4000)] },
      {
        ...release,
        at: "2026-12-13T10:00:00Z",
        quantity: 2,
        lines: [line(-8000)],
      },
      {
        ...release,
        at: "2026-12-13T11:00:00Z",
        quantity: -1,
        lines: [line(4000)],
      },
      { ...adjustment, lines: [line(-2000)] },
      { ...adjustment, lines: [line(1000)] },
      { ...adjustment, id: "wire", lines: [line(-125, "wire")] },
    ],
  };
  const inv = model.inventory(board);
  const item = inv.parts.get("screw");
  assert.equal(item.stock, 7000);
  assert.equal(item.needed, 8000);
  assert.equal(item.buy, 1000);
  assert.equal(model.partHistory(board, "screw")[0].stock, item.stock);
  assert.equal(inv.parts.get("wire").stock, 1125);
  const usage = model.orderUsage(inv, order);
  assert.equal(usage[0].used, 9000);
  assert.equal(usage[1].used, 125);
  assert.equal(model.modelOutput(inv)[0].made, 2);
  assert.equal(
    model.modelOutput(inv, Date.parse("2026-12-13T00:00:00Z"))[0].made,
    1,
  );
  assert.equal(model.modelOutput(inv)[0].left, 2);
  assert.equal(model.modelOutput(inv)[0].stock, 1);
});
