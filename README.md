# eslint-config-sync

将 ESLint flat config 转换为 oxlint 兼容规则集的代码生成工具。

## 这是什么

本工具读取四个 ESLint config，逐条比对 oxlint 是否支持，生成可被外部项目 import 的 `oxlint.rules.ts`。每次运行都会基于当前安装的 oxlint 版本重新生成最新兼容规则。

规则来源（声明顺序即合并顺序，后者覆盖前者）：

- `eslint.configs.recommended`
- `tseslint.configs.strictTypeChecked`
- `tseslint.configs.stylisticTypeChecked`
- `eslintPluginUnicorn.configs.recommended`

## 迁移策略

- **eslint / typescript-eslint**：仅生成 oxlint 已支持且处于开启状态的规则，丢弃不支持的规则与重复规则（`tseslint` 的 eslint-recommended 在 strict / stylistic 中各出现一次，以及 core 与 `@typescript-eslint` 互为覆盖的规则）。`@typescript-eslint/*` 优先映射到 oxlint 的 `typescript` scope，不支持时回退到 `eslint` core（如 `no-unused-vars`）。
- **unicorn**：oxlint 原生支持的走原生规则；不支持的通过 `unicorn-js` jsPlugin 别名兜底（保留 `eslint-plugin-unicorn` 依赖）。
- 仅保留 severity（`deny` / `warn`），丢弃 ESLint 的 options 数组（oxlint 的 options schema 不一致）；被丢弃 options 的规则会在运行输出中列出供复核。

## 使用

```bash
pnpm generate      # 或 node src/generate-oxlint-rules.ts
```

运行后在项目根目录生成 `oxlint.rules.ts`，并向 stdout 打印统计信息：规则数（core / typescript / unicorn 原生 / unicorn-js 兜底）、被丢弃的规则、丢弃了 options 的规则。

## 产物

`oxlint.rules.ts` 导出 `deferOxlintConfig`，结构为：

- `rules`：规则名 -> severity 的映射。core 规则无前缀（`no-debugger`），TS 规则为 `typescript/*`，unicorn 原生为 `unicorn/*`，unicorn 兜底为 `unicorn-js/*`。
- `jsPlugins`：当存在 unicorn 兜底规则时，声明 `{ name: "unicorn-js", specifier: "eslint-plugin-unicorn" }`。

外部项目安装后通过包名直接 import，再 **展开** 合并到各自的 oxlint 配置：

```ts
import { defineConfig } from "oxlint";
import { deferOxlintConfig } from "eslint-config-sync";

export default defineConfig({
  ...deferOxlintConfig,
  // 项目自有规则
});
```

> ⚠️ **不要用 `extends` 消费**：oxlint 的 `extends` 不会继承 `jsPlugins`（只继承 `rules`），会导致 `unicorn-js/*` 兜底规则失效。必须通过 import + 展开的方式合并。详见 [oxlint-jsplugins-extends-caveat](memory)。

## 查看 oxlint 支持的规则

```bash
pnpm exec oxlint --rules -f json
```

> `--rules` 不带 `-f json` 时无输出，必须指定格式。
