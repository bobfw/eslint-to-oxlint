import { defineConfig } from "oxlint";

import { deferOxlintConfig } from "./oxlint.rules.ts";

export default defineConfig({
  extends: [deferOxlintConfig],
  // 命令行脚本，输出就是给人看的
  overrides: [{ files: ["src/**"], rules: { "no-console": "off" } }],
});
