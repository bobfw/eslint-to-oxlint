# 任务描述

## 目标

要将 src/eslint.config.demo.ts 从 eslint 迁移到 oxlint，要生成oxlint 可用的 rules。最终产物为一个脚本，每次调用即可生成最新新的兼容规则

## 迁移策略

- eslint.configs.recommended / tseslint.configs.strictTypeChecked / tseslint.configs.stylisticTypeChecked 仅生成相关开启的 rules并排除掉oxlint 不支持的规则，和一些重复性的规则。
- eslintPluginUnicorn.configs.recommended 如果 oxlint 支持就生成oxlint 的规则，如果oxlint不支持就以 oxlint 插件的形式，支持其他不支持规则
