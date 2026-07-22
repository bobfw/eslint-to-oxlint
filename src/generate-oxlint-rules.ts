/**
 * 生成 oxlint 兼容规则。
 *
 * 规则来源（四个 ESLint config）：
 *   eslint.configs.recommended
 *   tseslint.configs.strictTypeChecked
 *   tseslint.configs.stylisticTypeChecked
 *   eslintPluginUnicorn.configs.recommended
 *
 * 迁移策略（见 README.md）：
 *  - eslint / typescript-eslint 规则：仅生成 oxlint 支持的、开启的规则，丢弃不支持
 *    及重复规则（tseslint 的 eslint-recommended 在 strict/stylistic 中各出现一次，
 *    以及 core 与 @typescript-eslint 互为覆盖的规则）。
 *  - unicorn 规则：oxlint 支持的走原生规则；不支持的以 jsPlugin 别名 `unicorn-js`
 *    兜底（保留 eslint-plugin-unicorn 依赖）。
 *  - 仅保留 severity（deny/warn），丢弃 ESLint 的 options 数组（oxlint 的 options
 *    schema 不一致）；被丢弃 options 的规则会在 stdout 列出供复核。
 *
 * 产物：项目根目录的 oxlint.rules.ts（带类型声明，由 oxlint 的 defineConfig 提供），
 * 供外部项目 import + 展开合并到各自的 oxlint 配置。
 *
 * 运行：node src/generate-oxlint-rules.ts
 */
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintPluginUnicorn from "eslint-plugin-unicorn";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";

type Severity = "deny" | "warn";

// --- 1. 组合四个 ESLint config（与 demo 顺序一致） ----------------------------
const flatConfigs = [
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  eslintPluginUnicorn.configs.recommended,
] as ReadonlyArray<Record<string, unknown>>;

// --- 2. 按声明顺序合并 rules（后者覆盖前者），收集开启的规则 -------------------
// 这些 config 的 files 过滤要么为空（作用于全部文件），要么是 **/*.{ts,tsx,...}
// （TS 文件），对项目内的 TS 文件全部命中，因此逐条应用即可。
const merged: Record<string, unknown> = {};
for (const entry of flatConfigs) {
  const rules = entry?.rules as Record<string, unknown> | undefined;
  if (!rules) continue;
  for (const [name, value] of Object.entries(rules)) {
    merged[name] = value;
  }
}

// --- 3. 获取 oxlint 支持的规则目录 -------------------------------------------
const require = createRequire(import.meta.url);
const oxlintMain = require.resolve("oxlint");
const oxlintBin = join(dirname(dirname(oxlintMain)), "bin", "oxlint");
const oxRulesJson = execFileSync(process.execPath, [oxlintBin, "--rules", "-f", "json"], {
  encoding: "utf-8",
});

type OxRule = { scope: string; value: string; category: string; type_aware: boolean };
const oxRules = JSON.parse(oxRulesJson) as OxRule[];
const byScope: Record<string, Set<string>> = {};
for (const r of oxRules) (byScope[r.scope] ??= new Set()).add(r.value);

// --- 4. ESLint 规则名 -> oxlint (scope, value)，含 TS -> core 回退 -----------
// oxlint 常以 core 实现替代 TS 专属规则（如 no-unused-vars 只在 eslint scope）。
function mapToOxlint(name: string): { scope: string; value: string } | null {
  if (name.startsWith("@typescript-eslint/")) {
    const value = name.slice("@typescript-eslint/".length);
    if (byScope["typescript"]?.has(value)) return { scope: "typescript", value };
    if (byScope["eslint"]?.has(value)) return { scope: "eslint", value };
    return null;
  }
  if (name.startsWith("unicorn/")) {
    const value = name.slice("unicorn/".length);
    if (byScope["unicorn"]?.has(value)) return { scope: "unicorn", value };
    return null; // 交由 jsPlugin 兜底
  }
  // 其余视作 core eslint 规则（本项目未使用 import/ 等其它前缀）
  if (byScope["eslint"]?.has(name)) return { scope: "eslint", value: name };
  return null;
}

function toSeverity(value: unknown): Severity | null {
  const head = Array.isArray(value) ? value[0] : value;
  if (head === 2 || head === "error") return "deny";
  if (head === 1 || head === "warn") return "warn";
  return null; // off / 0
}

// --- 5. 拆分：oxlint 原生规则 vs unicorn-js 兜底；按 oxlint key 去重 ----------
const rules: Record<string, Severity> = {};
const jsPluginRules: Record<string, Severity> = {};
const dropped: string[] = [];
const lostOptions: string[] = [];
const emitted = new Set<string>();

for (const [name, value] of Object.entries(merged)) {
  const sev = toSeverity(value);
  if (!sev) continue; // 被关闭的规则跳过
  if (Array.isArray(value) && value.length > 1) lostOptions.push(name);

  const mapped = mapToOxlint(name);
  if (mapped) {
    const key = mapped.scope === "eslint" ? mapped.value : `${mapped.scope}/${mapped.value}`;
    if (emitted.has(key)) {
      dropped.push(`${name} (dup -> ${key})`);
      continue;
    }
    emitted.add(key);
    rules[key] = sev;
  } else if (name.startsWith("unicorn/")) {
    jsPluginRules[`unicorn-js/${name.slice("unicorn/".length)}`] = sev;
  } else {
    dropped.push(name);
  }
}

// --- 6. 序列化为 TS（带类型）并写入 -----------------------------------------
// 类型由 oxlint 的 defineConfig 提供：rules 是 DummyRuleMap（含 [k: string] 索引签名，
// 可容纳动态的 unicorn-js/* 键），值为 AllowWarnDeny。仅 severity 对所有规则都类型安全。
const allRules: Record<string, Severity> = { ...rules, ...jsPluginRules };
const hasUnicornJs = Object.keys(jsPluginRules).length > 0;

const rulesLines = Object.entries(allRules)
  .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  .join("\n");

const jsPluginsBlock = hasUnicornJs
  ? `\n  jsPlugins: [\n    { name: "unicorn-js", specifier: "eslint-plugin-unicorn" },\n  ],`
  : "";

// const tsSource = `import { defineConfig } from "oxlint";

// export default defineConfig({
//   rules: {
// ${rulesLines}
//   },${jsPluginsBlock}
// });
// `;

const tsSource = `export const deferOxlintConfig: {
  rules: Record<string, "allow" | "off" | "warn" | "error" | "deny">
  jsPlugins: { name: string; specifier: string }[]
} = {
  rules: {
  ${rulesLines}
  }, ${jsPluginsBlock}
}
`;

const outPath = fileURLToPath(new URL("../oxlint.rules.ts", import.meta.url));
writeFileSync(outPath, tsSource);

// --- 7. 汇报 ----------------------------------------------------------------
const core = Object.keys(rules).filter((k) => !k.includes("/")).length;
const tsVariant = Object.keys(rules).filter((k) => k.startsWith("typescript/")).length;
const unicornNative = Object.keys(rules).filter((k) => k.startsWith("unicorn/")).length;
console.log(`✔ wrote ${outPath}`);
console.log(
  `  oxlint rules: ${Object.keys(rules).length + Object.keys(jsPluginRules).length} ` +
    `(core ${core}, typescript ${tsVariant}, unicorn-native ${unicornNative}, ` +
    `unicorn-js ${Object.keys(jsPluginRules).length})`,
);
console.log(`  dropped (unsupported/dup): ${dropped.length}`);
if (dropped.length) {
  const sample = dropped.slice(0, 30).join(", ");
  console.log(`    ${sample}${dropped.length > 30 ? " …" : ""}`);
}
console.log(`  rules with dropped options: ${lostOptions.length}`);
if (lostOptions.length) {
  const sample = lostOptions.slice(0, 20).join(", ");
  console.log(`    ${sample}${lostOptions.length > 20 ? " …" : ""}`);
}
