// Regenerates packages/sdk/src/errors.ts from idl/debut.json.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const idl = JSON.parse(readFileSync(new URL("idl/debut.json", root), "utf8"));
const rows = idl.errors.map(
  (e: { code: number; name: string; msg: string }) => `  { code: ${e.code}, name: ${JSON.stringify(e.name)}, msg: ${JSON.stringify(e.msg)} },`,
);

writeFileSync(
  new URL("packages/sdk/src/errors.ts", root),
  `// Generated from idl/debut.json by scripts/idl.sh; test/idl.test.ts checks it stays in sync.

export interface DebutErrorInfo {
  code: number;
  name: string;
  msg: string;
}

export const DEBUT_ERRORS: DebutErrorInfo[] = [
${rows.join("\n")}
];

/** Looks up a program error by code, or finds it in a log line or error message. */
export function debutError(codeOrText: number | string): DebutErrorInfo | undefined {
  if (typeof codeOrText === "number") return DEBUT_ERRORS.find((e) => e.code === codeOrText);
  const m = codeOrText.match(/Error Number: (\\d+)|custom program error: 0x([0-9a-f]+)/i);
  if (!m) return undefined;
  return debutError(m[1] ? Number(m[1]) : parseInt(m[2], 16));
}
`,
);
