const ts = require("typescript"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function loader(globals = {}) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const requireModule = (name) =>
      name.startsWith(".")
        ? load(path.resolve(path.dirname(file), name + ".ts"))
        : require(name);
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        module,
        exports: module.exports,
        require: requireModule,
        URL,
        Intl,
        Date,
        AbortController,
        setTimeout,
        clearTimeout,
        ...globals,
      },
      { filename: file },
    );
    return module.exports;
  }
  return load;
}
module.exports = { loader, load: loader() };
