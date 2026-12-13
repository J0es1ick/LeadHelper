export interface Media {
  id: string;
  type: string;
  name: string;
  size: number;
}
export interface Row {
  files?: Media[];
  id: string;
  name: string;
  notes: string;
}
export interface Line {
  partId: string;
  amount: number;
}
export interface Part extends Row {
  code: string;
  category: string;
  unit: string;
  location: string;
  opening: number;
}
export interface Device extends Row {
  steps?: string[];
  code: string;
  version: string;
  lines: Line[];
}
export const lines = [
  "Резка",
  "Гибка",
  "Сварка",
  "Покраска",
  "Сборка",
] as const;
export interface LineTask extends Row {
  completed?: number;
  assignees?: string[];
  orderId: string;
  deviceId: string;
  line: string;
  owner: string;
  quantity: number;
  date: string;
  status: string;
  createdAt?: string;
  startedAt?: string;
  finishedAt?: string;
}
// Old tasks and shortcuts from the team page only carry a single owner.
export function taskAssignees(task: LineTask) {
  return task.assignees ?? (task.owner ? [task.owner] : []);
}
export type Assignments = Partial<Record<string, string[]>>;
export interface TaskPlan {
  generate: string[];
  lineAssignees?: Assignments;
}
export function taskPlan(
  generate: string[],
  assignments: Assignments,
): TaskPlan {
  const lineAssignees: Assignments = {};
  for (const line of generate) {
    // [] is an explicit choice to leave this line unassigned.
    if (assignments[line] !== undefined)
      lineAssignees[line] = assignments[line];
  }
  return Object.keys(lineAssignees).length
    ? { generate, lineAssignees }
    : { generate };
}
export interface Order extends Row {
  project?: string;
  projectUrl?: string;
  checks?: number[];
  deviceId: string;
  start: string;
  date: string;
  owner: string;
  status: string;
  quantity: number;
  completed: number;
  snapshot?: Device;
}
export interface Receipt extends Row {
  code: string;
  date: string;
  status: string;
  lines: Line[];
}
export interface Shipment extends Row {
  taskId?: string;
  contact?: string;
  phone?: string;
  email?: string;
  vehicle?: string;
  carrier?: string;
  sentDate?: string;
  eta?: string;
  deliveredDate?: string;
  orderId: string;
  date: string;
  status: string;
  quantity: number;
  address: string;
  tracking: string;
  serials: string;
}
export interface Guide extends Row {
  deviceId: string;
  version: string;
  body: string;
  link: string;
}
export interface Records {
  tasks: LineTask;
  parts: Part;
  devices: Device;
  orders: Order;
  receipts: Receipt;
  shipments: Shipment;
  guides: Guide;
}
export type Kind = keyof Records;
export type Tab = Kind | "overview" | "activity" | "team" | "stock";
export interface Entry {
  at: string;
  author: string;
  kind: Kind;
  id: string;
  name: string;
  action: string;
  detail: string;
}
export interface Movement {
  at?: string;
  author?: string;
  kind: "parts" | "receipts" | "orders" | "adjustments";
  id: string;
  name: string;
  deviceId?: string;
  quantity?: number;
  lines: Line[];
  orderId?: string;
  reason?: string;
}
export type Board = { [K in Kind]: Records[K][] } & {
  revision: string;
  activity: Entry[];
  movements?: Movement[];
};
export type OpenRecord = { [K in Kind]: { kind: K; value: Records[K] } }[Kind];
export type Open = (record: OpenRecord, edit?: boolean) => void;
export const tabs: Record<Tab, string> = {
  overview: "Обзор",
  tasks: "Задачи",
  team: "Команда",
  stock: "Остатки",
  orders: "План производства",
  devices: "Устройства",
  parts: "Склад деталей",
  receipts: "Поставки",
  shipments: "Отгрузки",
  guides: "Инструкции",
  activity: "Журнал изменений",
};
export const collection: Record<Kind, { single: string; add: string }> = {
  tasks: { single: "Задача", add: "Новая задача" },
  parts: { single: "Деталь", add: "Добавить деталь" },
  devices: { single: "Устройство", add: "Добавить устройство" },
  orders: { single: "Партия", add: "Новая партия" },
  receipts: { single: "Поставка", add: "Новая поставка" },
  shipments: { single: "Отгрузка", add: "Новая отгрузка" },
  guides: { single: "Инструкция", add: "Новая инструкция" },
};
export const statuses: Record<string, string> = {
  paused: "На паузе",
  finished: "Выполнено",
  planned: "В плане",
  active: "В работе",
  done: "Собрано",
  cancelled: "Отменено",
  expected: "Ожидается",
  received: "Принято",
  sent: "В пути",
  delivered: "Доставлено",
};
export const choices = {
  tasks: ["planned", "active", "paused", "finished", "cancelled"],
  orders: ["planned", "active", "done", "cancelled"],
  receipts: ["expected", "received", "cancelled"],
  shipments: ["planned", "sent", "delivered", "cancelled"],
};
export function createRecord(kind: Kind, today: string): OpenRecord {
  const row = { id: "", name: "", notes: "" };
  switch (kind) {
    case "tasks":
      return {
        kind,
        value: {
          ...row,
          orderId: "",
          deviceId: "",
          line: lines[0],
          owner: "",
          quantity: 1,
          date: today,
          status: "planned",
        },
      };
    case "parts":
      return {
        kind,
        value: {
          ...row,
          code: "",
          unit: "шт",
          opening: 0,
          category: "",
          location: "",
        },
      };
    case "devices":
      return { kind, value: { ...row, code: "", version: "", lines: [] } };
    case "orders":
      return {
        kind,
        value: {
          ...row,
          deviceId: "",
          owner: "",
          start: today,
          date: today,
          quantity: 1,
          completed: 0,
          status: "planned",
        },
      };
    case "receipts":
      return {
        kind,
        value: { ...row, code: "", date: today, status: "expected", lines: [] },
      };
    case "shipments":
      return {
        kind,
        value: {
          ...row,
          orderId: "",
          date: today,
          status: "planned",
          address: "",
          tracking: "",
          serials: "",
          quantity: 1,
        },
      };
    case "guides":
      return {
        kind,
        value: { ...row, deviceId: "", version: "", link: "", body: "" },
      };
  }
}
export const amount = (value: number) =>
  (value / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 3 });
export const isOpen = (order: Order) =>
  order.status === "active" || order.status === "planned";
export const byDate = (a: { date: string }, b: { date: string }) =>
  a.date.localeCompare(b.date);
export const byName = (a: Row, b: Row) =>
  a.name.localeCompare(b.name, "ru", { numeric: true });
export const deviceLabel = (model?: Device) =>
  model
    ? [model.name, model.code, model.version].filter(Boolean).join(" · ")
    : "";
export function inventory(board: Board) {
  const models = new Map(board.devices.map((device) => [device.id, device]));
  const model = (order: Order) => order.snapshot ?? models.get(order.deviceId);
  const items = board.parts.map((part) => ({
    part,
    stock: part.opening,
    expected: 0,
    needed: 0,
    used: 0,
    adjusted: 0,
    missing: 0,
    buy: 0,
  }));
  const parts = new Map(items.map((item) => [item.part.id, item]));
  const orders = new Map(
    board.orders.map((order) => [order.id, { order, shipped: 0, reserved: 0 }]),
  );
  for (const receipt of board.receipts) {
    for (const line of receipt.lines) {
      const item = parts.get(line.partId)!;
      if (receipt.status === "expected") item.expected += line.amount;
      if (receipt.status === "received") item.stock += line.amount;
    }
  }
  for (const order of board.orders) {
    if (order.status === "cancelled") continue;
    for (const line of model(order)?.lines ?? []) {
      const item = parts.get(line.partId)!;
      item.used += line.amount * order.completed;
      item.stock -= line.amount * order.completed;
      item.needed += line.amount * (order.quantity - order.completed);
    }
  }
  // Receipts and normative consumption are already in the documents above.
  const extras = new Map<string, Map<string, number>>();
  for (const m of board.movements ?? []) {
    if (m.kind !== "adjustments") continue;
    const item = parts.get(m.id)!;
    const delta = m.lines[0].amount;
    item.adjusted += delta;
    item.stock += delta;
    if (m.orderId) {
      const byPart = extras.get(m.orderId) ?? new Map<string, number>();
      byPart.set(m.id, (byPart.get(m.id) ?? 0) - delta);
      extras.set(m.orderId, byPart);
    }
  }
  for (const item of items) {
    item.missing = Math.max(0, item.needed - item.stock);
    item.buy = Math.max(0, item.missing - item.expected);
  }
  for (const row of board.shipments) {
    const batch = orders.get(row.orderId)!;
    if (row.status === "planned") batch.reserved += row.quantity;
    if (row.status === "sent" || row.status === "delivered")
      batch.shipped += row.quantity;
  }
  const shortages = items
    .filter((item) => item.missing > 0)
    .sort(
      (a, b) => Number(b.buy > 0) - Number(a.buy > 0) || byName(a.part, b.part),
    );
  const openOrders = board.orders.filter(isOpen).sort(byDate);
  const ready = Array.from(orders.values()).reduce(
    (sum, batch) => sum + batch.order.completed - batch.shipped,
    0,
  );
  const finished = Array.from(orders.values())
    .filter(({ order, reserved }) => order.completed > 0 || reserved > 0)
    .map(({ order, reserved, shipped }) => ({
      order,
      model: model(order),
      reserved,
      shipped,
      onHand: order.completed - shipped,
      free: Math.max(0, order.completed - shipped - reserved),
    }));
  return {
    board,
    items,
    shortages,
    parts,
    model,
    orders,
    openOrders,
    extras,
    ready,
    finished,
  };
}
export type Inventory = ReturnType<typeof inventory>;

export const isWhole = (unit: string) =>
  ["шт", "компл"].includes(unit.trim().toLowerCase().replace(/\.$/, ""));

export function taskDone(t: LineTask) {
  return t.status === "finished" ? t.quantity : (t.completed ?? 0);
}

export function workload(tasks: LineTask[], today: string) {
  return lines.map((line) => {
    const active = tasks.filter(
      (t) =>
        t.line === line && t.status !== "cancelled" && t.status !== "finished",
    );
    const remaining = (status: string) =>
      active.reduce(
        (sum, t) => sum + (t.status === status ? t.quantity - taskDone(t) : 0),
        0,
      );
    const volume = [
      remaining("active"),
      remaining("planned"),
      remaining("paused"),
    ];
    return {
      line,
      total: active.length,
      volume,
      quantity: volume.reduce((sum, n) => sum + n, 0),
      overdue: active.filter((t) => t.date < today).length,
      unassigned: active.filter((t) => !taskAssignees(t).length).length,
    };
  });
}

export function modelOutput(inv: Inventory, since?: number) {
  const rows = new Map(
    inv.board.devices.map((device) => [
      device.id,
      { device, made: 0, left: 0, stock: 0, planned: 0 },
    ]),
  );
  for (const { order, shipped } of inv.orders.values()) {
    if (order.status === "cancelled") continue;
    const row = rows.get(order.deviceId)!;
    row.planned += order.quantity;
    row.stock += order.completed - shipped;
    row.left += order.quantity - order.completed;
    if (since === undefined) row.made += order.completed;
  }
  if (since !== undefined)
    for (const m of inv.board.movements ?? []) {
      if (
        m.kind !== "orders" ||
        !m.at ||
        Date.parse(m.at) < since ||
        !m.deviceId
      )
        continue;
      const row = rows.get(m.deviceId);
      if (row) row.made += m.quantity ?? 0;
    }
  return [...rows.values()]
    .filter((r) => r.planned || r.made)
    .sort(
      (a, b) =>
        b.left - a.left || b.made - a.made || byName(a.device, b.device),
    );
}

export function orderUsage(inv: Inventory, order: Order) {
  const extras = inv.extras.get(order.id);
  const norms = new Map(
    inv.model(order)?.lines.map((l) => [l.partId, l.amount]) ?? [],
  );
  return [...new Set([...norms.keys(), ...(extras?.keys() ?? [])])].map(
    (partId) => {
      const norm = norms.get(partId) ?? 0;
      return {
        partId,
        amount: norm,
        used: norm * order.completed + (extras?.get(partId) ?? 0),
      };
    },
  );
}

export function partHistory(board: Board, id: string) {
  let stock = 0;
  const entries = [];
  for (const m of board.movements ?? []) {
    const line = m.lines.find((l) => l.partId === id);
    if (line) {
      stock += line.amount;
      entries.push({ movement: m, delta: line.amount, stock });
    }
  }
  return entries.reverse();
}
