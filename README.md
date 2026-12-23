# eslint-to-oxlint

团队统一的 oxlint + oxfmt 配置。目标：任何人或 Agent 写的代码都遵循同一套写法。

## 接入

安装 `oxlint`、`oxfmt`、`tsrs`（类型感知规则的后端）和 `eslint-plugin-unicorn`，把 `oxlint.rules.ts` 和 `oxfmt.base.ts` 复制到项目根目录，然后创建两个配置文件。

`oxlint.config.ts`：

```ts
import { defineConfig } from "oxlint";

import { deferOxlintConfig } from "./oxlint.rules.ts";

export default defineConfig({
  extends: [deferOxlintConfig],
  // 项目自有规则写在这里的 rules / overrides，会叠加在共享规则之上
});
```

`oxfmt.config.ts`：

```ts
import { defineConfig } from "oxfmt";

import { deferOxfmtConfig } from "./oxfmt.base.ts";

export default defineConfig(deferOxfmtConfig);
```

> ⚠️ 不能作为 npm 包安装使用：Node 不处理 `node_modules` 内的 `.ts`。同一 monorepo 内可以用 workspace 引用。
>
> `tsconfig.json` 需要开启 `allowImportingTsExtensions`（要求 `noEmit`）。

> ⚠️ oxlint 配置必须用 `extends`，不要用 `...deferOxlintConfig` 展开：展开后再写 `rules` 会把共享规则整个替换掉。

在 `package.json` 中加入检查命令，并在 CI 中设为合并的必要条件：

```json
"check": "oxfmt --check && oxlint && tsrs -b --fast"
```

在项目的 `CLAUDE.md` / `AGENTS.md` 中加入：

```md
- 完成任务前必须运行 `pnpm check` 并全部通过；格式问题用 `pnpm oxfmt` 修复，可自动修复的规则用 `pnpm oxlint --fix`。
- 不要为了通过检查而关闭规则或添加 disable 注释；确有必要时先征得同意，并在注释中写明原因。
- 新增功能前先找现有的同类实现，沿用它的目录结构、命名和依赖。
```

## 规则来源

后者覆盖前者：

1. oxlint 的 `correctness` 类别（含 import、promise、react、jsx-a11y 插件）
2. `eslint.configs.recommended`
3. `tseslint.configs.strictTypeChecked`
4. `tseslint.configs.stylisticTypeChecked`
5. `eslintPluginUnicorn.configs.recommended`
6. `src/generate-oxlint-rules.ts` 中的 `teamRules`

oxlint 原生支持的走原生规则；未支持的 unicorn 规则以 `unicorn-js/*` 运行原插件，因此使用方需要安装 `eslint-plugin-unicorn`；其余丢弃。React 规则（hooks、JSX、React Compiler）已内置，非 React 项目不受影响。被丢弃的规则会在生成时列出。

`correctness` 类别整体开启，因此升级 oxlint 可能带来新的报错，这是预期行为。

## 修改规则

1. 在 `teamRules` 中增改规则，格式选项改 `oxfmt.base.ts`。
2. 运行 `pnpm generate`，提交更新后的 `oxlint.rules.ts`。
3. 运行 `pnpm check`。

升级 oxlint 或上游 ESLint 插件后，同样需要重新生成并检查 diff。

查看 oxlint 支持的规则（必须指定 `-f json`）：

```bash
pnpm exec oxlint --rules -f json
```
