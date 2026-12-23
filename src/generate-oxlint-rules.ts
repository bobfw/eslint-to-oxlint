import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * 生成团队统一的 oxlint 配置，规则来源见 README.md。
 *
 * 产物是 .ts，供复制或 workspace 引用：Node 不支持对 node_modules 内的 .ts 做类型剥离，
 * 因此不能作为 npm 包安装使用。
 *
 * 运行：pnpm generate
 */
import eslint from "@eslint/js";
import eslintPluginUnicorn from "eslint-plugin-unicorn";
import tseslint from "typescript-eslint";

interface OxRule {
  scope: string;
  value: string;
}

function isOxRules(value: unknown): value is OxRule[] {
  return (
    Array.isArray(value) &&
    value.every(
      (rule: unknown) =>
        typeof rule === "object" &&
        rule !== null &&
        "scope" in rule &&
        typeof rule.scope === "string" &&
        "value" in rule &&
        typeof rule.value === "string",
    )
  );
}

// --- 1. 按声明顺序合并上游规则（后者覆盖前者） --------------------------------
const upstream: Record<string, unknown> = {};
for (const { rules } of [
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  eslintPluginUnicorn.configs.recommended,
]) {
  Object.assign(upstream, rules);
}

// --- 2. 团队补充规则（oxlint 规则名），优先级最高 ------------------------------
const teamRules: Record<string, "deny" | "off" | ["deny", object]> = {
  "array-callback-return": "deny",
  curly: "deny",
  eqeqeq: "deny",
  "no-console": "deny",
  "no-promise-executor-return": "deny",
  "no-self-compare": "deny",
  "object-shorthand": "deny",
  "import/no-self-import": "deny",
  "promise/no-multiple-resolved": "deny",
  "promise/prefer-await-to-then": "deny",
  "typescript/consistent-type-imports": "deny",
  "typescript/no-unsafe-type-assertion": "deny",
  "typescript/switch-exhaustiveness-check": "deny",
  // 与 oxfmt 互相打架：oxfmt 把十六进制转成小写，并去掉嵌套三元的括号
  "unicorn/number-literal-case": "off",
  "unicorn/no-nested-ternary": "off",
  "no-nested-ternary": "deny",
  // 编辑器和 Agent 默认生成带 * 的 JSDoc
  "unicorn-js/no-asterisk-prefix-in-documentation-comments": "off",
  // 缩写是否合适交给团队判断
  "unicorn-js/name-replacements": "off",
  // 重复规则：行尾是覆盖它的那条
  "unicorn/no-static-only-class": "off", // typescript/no-extraneous-class
  "unicorn/no-this-assignment": "off", // typescript/no-this-alias
  "unicorn/prefer-includes": "off", // typescript/prefer-includes
  "unicorn/prefer-string-starts-ends-with": "off", // typescript/prefer-string-starts-ends-with
  "unicorn-js/no-chained-comparison": "off", // oxc/bad-comparison-sequence
  "unicorn-js/no-unnecessary-boolean-comparison": "off", // typescript/no-unnecessary-boolean-literal-compare
  "unicorn-js/no-useless-coercion": "off", // typescript/no-unnecessary-type-conversion
  "unicorn-js/prefer-regexp-exec": "off", // typescript/prefer-regexp-exec
  "typescript/prefer-find": "off", // unicorn/prefer-array-find
  "typescript/prefer-for-of": "off", // unicorn-js/no-for-loop
  "typescript/require-array-sort-compare": "off", // unicorn-js/require-array-sort-compare
  // React
  // 允许 onClick={async () => …}
  "typescript/no-misused-promises": ["deny", { checksVoidReturn: { attributes: false } }],
  // 组件用 return null 表示不渲染
  "unicorn/no-null": "off",
  "jsx-a11y/alt-text": "deny",
  "react/button-has-type": "deny",
  "react/checked-requires-onchange-or-readonly": "deny",
  "react/display-name": "deny",
  "react/error-boundaries": "deny",
  "react/exhaustive-deps": "deny",
  "react/globals": "deny",
  "react/immutability": "deny",
  "react/incompatible-library": "deny",
  "react/jsx-key": "deny",
  "react/jsx-no-comment-textnodes": "deny",
  "react/jsx-no-duplicate-props": "deny",
  "react/jsx-no-script-url": "deny",
  "react/jsx-no-target-blank": "deny",
  "react/jsx-no-undef": "deny",
  "react/jsx-props-no-spread-multi": "deny",
  "react/no-children-prop": "deny",
  "react/no-danger-with-children": "deny",
  "react/no-direct-mutation-state": "deny",
  "react/no-find-dom-node": "deny",
  "react/no-is-mounted": "deny",
  "react/no-render-return-value": "deny",
  "react/no-string-refs": "deny",
  "react/no-unescaped-entities": "deny",
  "react/no-unknown-property": "deny",
  "react/preserve-manual-memoization": "deny",
  "react/purity": "deny",
  "react/refs": "deny",
  "react/require-render-return": "deny",
  "react/rules-of-hooks": "deny",
  "react/set-state-in-effect": "deny",
  "react/set-state-in-render": "deny",
  "react/static-components": "deny",
  "react/unsupported-syntax": "deny",
  "react/use-memo": "deny",
  "react/void-dom-elements-no-children": "deny",
};

// --- 3. 获取 oxlint 支持的规则目录 -------------------------------------------
const oxlintMain = createRequire(import.meta.url).resolve("oxlint");
const oxlintBin = path.join(path.dirname(path.dirname(oxlintMain)), "bin", "oxlint");
const oxRules: unknown = JSON.parse(
  execFileSync(process.execPath, [oxlintBin, "--rules", "-f", "json"], {
    encoding: "utf8",
    // 避开本仓库的 oxlint.config.ts：它依赖产物，产物缺失或损坏时会无法重新生成
    cwd: tmpdir(),
  }),
);
if (!isOxRules(oxRules)) {
  throw new Error("oxlint --rules 的输出结构已变化");
}

const toKey = (scope: string, value: string) =>
  scope === "eslint" ? value : `${scope.replace("_", "-")}/${value}`;
const supported = new Set(oxRules.map(({ scope, value }) => toKey(scope, value)));

// --- 4. ESLint 规则名 -> oxlint 规则名 ---------------------------------------
// oxlint 常以 core 实现替代 TS 专属规则（如 no-unused-vars 只在 eslint scope）。
function toOxlintKey(name: string): string | undefined {
  const core = name.replace("@typescript-eslint/", "");
  const candidates = core === name ? [name] : [`typescript/${core}`, core];
  return candidates.find((key) => supported.has(key));
}

// --- 5. 合并规则 --------------------------------------------------------------
const rules: Record<string, unknown> = {};
const dropped: string[] = [];
for (const [name, value] of Object.entries(upstream)) {
  const [severity, ...options] = (Array.isArray(value) ? value : [value]) as unknown[];
  if (severity === "off" || severity === 0) {
    continue;
  }
  // oxlint 未原生支持的 unicorn 规则，通过 jsPlugins 运行原插件
  const key =
    toOxlintKey(name) ??
    (name.startsWith("unicorn/") ? name.replace("unicorn/", "unicorn-js/") : undefined);
  if (key === undefined) {
    dropped.push(name);
  } else {
    rules[key] = options.length > 0 ? ["deny", ...options] : "deny";
  }
}

for (const [key, severity] of Object.entries(teamRules)) {
  if (!supported.has(key) && !Object.hasOwn(rules, key)) {
    throw new Error(`oxlint 不支持团队规则 ${key}`);
  }
  rules[key] = severity;
}

// --- 6. 写入产物 --------------------------------------------------------------
const config = {
  plugins: ["typescript", "unicorn", "oxc", "import", "promise", "react", "jsx-a11y"],
  jsPlugins: [{ name: "unicorn-js", specifier: "eslint-plugin-unicorn" }],
  categories: { correctness: "deny" },
  options: { typeAware: true, typeCheck: true },
  rules,
};
const outPath = fileURLToPath(new URL("../oxlint.rules.ts", import.meta.url));
writeFileSync(
  outPath,
  `// 由 src/generate-oxlint-rules.ts 生成，请勿手动修改
import { defineConfig } from "oxlint";

export const deferOxlintConfig = defineConfig(${JSON.stringify(config)});
`,
);

const enabled = Object.values(rules).filter((value) => value !== "off").length;
console.log(`✔ wrote ${outPath}`);
console.log(`  listed rules (plus the correctness category): ${String(enabled)}`);
console.log(`  dropped (unsupported by oxlint): ${String(dropped.length)}`);
console.log(`    ${dropped.join(", ")}`);
