import { defineConfig } from "oxfmt";

// 显式写出每一项：避免 oxfmt 升级默认值或项目里的 .editorconfig 改变格式
export const deferOxfmtConfig = defineConfig({
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: false,
  jsxSingleQuote: false,
  quoteProps: "as-needed",
  trailingComma: "all",
  bracketSpacing: true,
  bracketSameLine: false,
  arrowParens: "always",
  endOfLine: "lf",
  insertFinalNewline: true,
  sortImports: true,
});
