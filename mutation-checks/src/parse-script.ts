import { extname } from "node:path";
import { type ParserPlugin, parse } from "@babel/parser";

const TYPED_EXTENSIONS = [".ts", ".mts", ".cts"];

function findLanguagePlugins(file: string): ParserPlugin[] {
  const extension = extname(file);
  if (extension === ".tsx") return ["typescript", "jsx"];
  return TYPED_EXTENSIONS.includes(extension) ? ["typescript"] : ["jsx"];
}

export function parseScript(file: string, source: string) {
  return parse(source, {
    sourceType: "module",
    plugins: [...findLanguagePlugins(file), "decorators"],
  }).program;
}
