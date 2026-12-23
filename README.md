# eslint-to-oxlint

将 ESLint flat config 转换为 oxlint 兼容规则集的代码生成工具。

## 这是什么

本工具读取三个 ESLint recommended config，逐条比对 oxlint 是否支持，生成可被外部项目 import 的 `oxlint.rules.js`。每次运行都会基于当前安装的 oxlint 版本重新生成最新兼容规则。

规则来源（声明顺序即合并顺序，后者覆盖前者）：

- `eslint.configs.recommended`
- `tseslint.configs.recommendedTypeChecked`
- `eslintPluginUnicorn.configs.recommended`

## 迁移策略

- 仅生成 oxlint 原生支持且处于开启状态的规则，其余丢弃，使用方无需安装任何 ESLint 插件。
- `@typescript-eslint/*` 优先映射到 oxlint 的 `typescript` scope，不支持时回退到 `eslint` core（如 `no-unused-vars`）。
- 仅保留 severity（`deny` / `warn`），丢弃 ESLint 的 options 数组（oxlint 的 options schema 不一致）；被丢弃 options 的规则会在运行输出中列出供复核。

## 使用

```bash
pnpm generate      # 或 node src/generate-oxlint-rules.ts
```

运行后在项目根目录生成 `oxlint.rules.js`，并向 stdout 打印统计信息：规则数（core / typescript / unicorn）、被丢弃的规则、丢弃了 options 的规则。

## 产物

`oxlint.rules.js`（类型见 `oxlint.rules.d.ts`）导出 `deferOxlintConfig`，其 `rules` 是规则名 -> severity 的映射。core 规则无前缀（`no-debugger`），TS 规则为 `typescript/*`，unicorn 规则为 `unicorn/*`。

外部项目安装后通过包名直接 import，再 **展开** 合并到各自的 oxlint 配置：

```ts
import { defineConfig } from "oxlint";
import { deferOxlintConfig } from "eslint-to-oxlint";

export default defineConfig({
  ...deferOxlintConfig,
  // 项目自有规则
});
```

`typescript/*` 中的类型感知规则需要使用方开启 `options.typeAware` 才会生效。

## 查看 oxlint 支持的规则

```bash
pnpm exec oxlint --rules -f json
```

> `--rules` 不带 `-f json` 时无输出，必须指定格式。
