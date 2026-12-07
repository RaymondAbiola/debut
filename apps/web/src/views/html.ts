export function html(strings: TemplateStringsArray, ...values: unknown[]) {
  return strings.reduce(
    (result, part, i) => result + part + (values[i] ?? ""),
    "",
  );
}
