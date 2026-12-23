/**
 * 生成 oxlint 兼容规则：取三个 ESLint 插件的 recommended 规则，只保留 oxlint 原生支持的。
 *
 * 仅保留 severity（deny/warn），丢弃 ESLint 的 options 数组（oxlint 的 options
 * schema 不一致）；被丢弃 options 的规则会在 stdout 列出供复核。
 *
 * 产物是 .js：Node 不支持对 node_modules 内的 .ts 做类型剥离，外部项目无法 import。
 * 类型声明在手写的 oxlint.rules.d.ts。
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

// --- 1. 组合 recommended config -------------------------------------------------
const flatConfigs = [
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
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
    return null;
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

// --- 5. 筛出 oxlint 原生支持的规则；按 oxlint key 去重 -----------------------
const rules: Record<string, Severity> = {};
const dropped: string[] = [];
const lostOptions: string[] = [];
const emitted = new Set<string>();

for (const [name, value] of Object.entries(merged)) {
  const sev = toSeverity(value);
  if (!sev) continue; // 被关闭的规则跳过
  const mapped = mapToOxlint(name);
  if (mapped) {
    const key = mapped.scope === "eslint" ? mapped.value : `${mapped.scope}/${mapped.value}`;
    if (emitted.has(key)) {
      dropped.push(`${name} (dup -> ${key})`);
      continue;
    }
    emitted.add(key);
    rules[key] = sev;
    if (Array.isArray(value) && value.length > 1) lostOptions.push(name);
  } else {
    dropped.push(name);
  }
}

// --- 6. 写入产物 -------------------------------------------------------------
const source = `// 由 src/generate-oxlint-rules.ts 生成，请勿手动修改
export const deferOxlintConfig = ${JSON.stringify({ rules }, null, 2)};
`;

const outPath = fileURLToPath(new URL("../oxlint.rules.js", import.meta.url));
writeFileSync(outPath, source);

// --- 7. 汇报 ----------------------------------------------------------------
const core = Object.keys(rules).filter((k) => !k.includes("/")).length;
const tsVariant = Object.keys(rules).filter((k) => k.startsWith("typescript/")).length;
const unicornNative = Object.keys(rules).filter((k) => k.startsWith("unicorn/")).length;
console.log(`✔ wrote ${outPath}`);
console.log(
  `  oxlint rules: ${Object.keys(rules).length} ` +
    `(core ${core}, typescript ${tsVariant}, unicorn ${unicornNative})`,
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
