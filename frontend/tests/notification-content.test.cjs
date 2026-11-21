const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  ts = require("typescript"),
  fs = require("node:fs"),
  vm = require("node:vm");
const mod = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync("src/features/integrations/bitrix-model.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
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
const { notificationRemoteText: clean } = mod.exports;
test("push text removes Bitrix navigation URLs and technical chat/message IDs", () => {
  assert.equal(
    clean(
      "BitrixGPT проанализировал звонок №12668 (/online/?IM_DIALOG=chat285398&IM_MESSAGE=6019224)",
    ),
    "BitrixGPT проанализировал звонок №12668",
  );
  assert.equal(
    clean(
      "Готово (https://example.test/online/?IM_DIALOG=chat42&amp;IM_MESSAGE=100).",
    ),
    "Готово.",
  );
  assert.equal(clean("Ответ [CHAT_ID=123] [MESSAGE_ID=456]"), "Ответ");
  assert.equal(clean("Ответ IM_DIALOG=chat42&IM_MESSAGE=100"), "Ответ");
  assert.equal(clean("Диалог chat42"), "Чат");
  assert.equal(clean("Участник 0"), "Участник");
  assert.equal(clean("chat42", "Битрикс24"), "Битрикс24");
  assert.equal(
    clean(
      "---------- Евгений [сегодня в 12:45] #chat286132/6028290 План готов",
    ),
    "Евгений [сегодня в 12:45] План готов",
  );
});
test("notification cleaning keeps names, meaningful link labels, issue keys and ordinary URLs", () => {
  assert.equal(
    clean(
      "[USER=726 REPLACE]Евгений Крылов[/USER] пригласил [USER=5120 REPLACE]Дмитрий[/USER]",
    ),
    "Евгений Крылов пригласил Дмитрий",
  );
  assert.equal(
    clean(
      "[URL=/online/?IM_DIALOG=chat42&IM_MESSAGE=100]Анализ звонка[/URL] готов",
    ),
    "Анализ звонка готов",
  );
  assert.equal(
    clean("Проверь VSNR-89 и https://example.test/report?id=42"),
    "Проверь VSNR-89 и https://example.test/report?id=42",
  );
  assert.equal(clean("[Jira] VSNR-89 обновлена"), "[Jira] VSNR-89 обновлена");
});
