# 任务描述

## 目标

要将 src/main.ts 中的 eslint 规则生成oxlint 可用的 rules。最终产物为一个脚本，你需要在脚本中比较 这些规则在 oxlint 是否被支持，每次调用即可生成最新的兼容规则

## 迁移策略

- eslint.configs.recommended / tseslint.configs.strictTypeChecked / tseslint.configs.stylisticTypeChecked 仅生成相关开启的 rules并排除掉oxlint 不支持的规则，和一些重复性的规则。
- eslintPluginUnicorn.configs.recommended 如果 oxlint 支持就生成oxlint 的规则，如果oxlint不支持就以 oxlint 插件的形式，支持其他不支持规则

## 其他

查看 oxlint 支持的规则
pnpm exec oxlint --rules -f json
