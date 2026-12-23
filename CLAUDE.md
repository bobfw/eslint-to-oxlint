# eslint-to-oxlint

团队统一的 oxlint + oxfmt 配置包，用法和规则来源见 README.md。

- `oxlint.rules.ts` 是生成产物，不要手动修改。改 `src/generate-oxlint-rules.ts` 后运行 `pnpm generate`。
- 格式选项在 `oxfmt.base.ts`。新增 lint 规则时确认它不与 oxfmt 冲突，否则 `check` 永远无法通过。
- 完成任务前必须运行 `pnpm check` 并全部通过。
- 不要为了通过检查而关闭规则或添加 disable 注释；确有必要时先征得同意，并写明原因。
