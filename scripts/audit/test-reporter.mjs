// Native Node test events; no production instrumentation or expected values are changed.
export default async function* report(source) {
  const result = {
    schemaVersion: 1,
    summary: null,
    coverage: null,
    slowTests: [],
    failures: [],
  };
  for await (const event of source) {
    if (event.type === "test:summary") result.summary = event.data;
    if (event.type === "test:coverage") result.coverage = event.data.summary;
    if (event.type === "test:pass" || event.type === "test:fail") {
      const d = event.data;
      result.slowTests.push({
        name: d.name,
        durationMs: d.details?.duration_ms ?? null,
        file: d.file?.replaceAll(process.cwd() + "/", "") ?? null,
      });
      if (event.type === "test:fail")
        result.failures.push({
          name: d.name,
          message: d.details?.error?.message ?? "test failed",
        });
    }
  }
  result.slowTests.sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0));
  result.slowTests = result.slowTests.slice(0, 30);
  yield JSON.stringify(result, null, 2) + "\n";
}
