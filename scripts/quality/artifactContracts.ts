export type FindingIdentity = {
  fingerprint: string; gate: string; severity: string;
  id?: string; tool?: string; ruleId?: string; path?: string | null; symbol?: string | null;
};
export type ToolEvidence = {
  id: string;
  mode: string;
  status: string;
  elapsedMs: number;
  findings: FindingIdentity[];
  version?: string | null;
  metrics?: Record<string, unknown>;
  error?: string | null;
  evaluatedPaths?: string[];
};
type ToolReport = Pick<ToolEvidence, 'id' | 'mode' | 'status' | 'version' | 'evaluatedPaths'> & { metrics: Record<string, unknown> };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function finding(value: unknown): value is FindingIdentity {
  return record(value) && nonEmpty(value.fingerprint)
    && (value.gate === 'mandatory' || value.gate === 'advisory')
    && nonEmpty(value.severity);
}

function findings(value: unknown): value is FindingIdentity[] {
  return Array.isArray(value) && value.every(finding);
}

export function checkedBaseline(value: unknown) {
  if (!record(value) || value.schemaVersion !== 1
    || !nonEmpty(value.configurationFingerprint) || !findings(value.findings)) return null;
  return { configurationFingerprint: value.configurationFingerprint, findings: value.findings };
}

function tool(value: unknown): value is ToolReport {
  return record(value) && nonEmpty(value.id) && nonEmpty(value.mode)
    && nonEmpty(value.status) && record(value.metrics)
    && (value.evaluatedPaths === undefined || (Array.isArray(value.evaluatedPaths) && value.evaluatedPaths.every(nonEmpty)))
    && (value.version === undefined || value.version === null || nonEmpty(value.version));
}

function evidence(value: unknown): value is ToolEvidence {
  return tool(value) && 'elapsedMs' in value && typeof value.elapsedMs === 'number'
    && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0
    && 'findings' in value && findings(value.findings);
}

export function checkedToolResults(value: unknown): ToolEvidence[] {
  const results: unknown[] = Array.isArray(value) ? value : [value];
  if (!results.length || !results.every(evidence)) throw new Error('Tool returned incomplete evidence');
  return results;
}

export function checkedComparisonReport(value: unknown) {
  if (!record(value) || value.schemaVersion !== 1 || !nonEmpty(value.commit)
    || !nonEmpty(value.analysisScopeFingerprint) || !findings(value.findings)) {
    throw new Error('Invalid or unsupported quality report');
  }
  const tools: unknown = value.tools;
  if (!Array.isArray(tools) || !tools.length || !tools.every(tool)
    || new Set(tools.map(row => row.id)).size !== tools.length) {
    throw new Error('Quality report tool results are missing, invalid, or duplicated');
  }
  const config = value.configuration;
  if (!record(config) || !nonEmpty(config.fingerprint)) throw new Error('Quality report configuration is missing');
  return {
    configurationFingerprint: config.fingerprint,
    analysisScopeFingerprint: value.analysisScopeFingerprint,
    environment: value.environment,
    findings: value.findings,
    tools,
  };
}

export function measured(status: unknown) {
  return status === 'success' || status === 'findings-detected';
}

export function requiredResultFailures(tools: readonly { id: string; mode: string }[], required: readonly string[]) {
  return required.flatMap(id => {
    const results = tools.filter(tool => tool.id === id);
    if (results.length > 1) return [`duplicate mandatory result: ${id}`];
    return results[0]?.mode === 'mandatory' ? [] : [`missing mandatory result: ${id}`];
  });
}

export function matchingGolden(value: unknown, baseline: unknown, commit: string) {
  return record(baseline) && nonEmpty(baseline.fingerprint)
    && record(value) && value.schemaVersion === 1 && value.commit === commit
    && value.equal === true && value.expectedFingerprint === baseline.fingerprint
    && value.actualFingerprint === baseline.fingerprint
    && Array.isArray(value.differences) && value.differences.length === 0;
}

export function compatibleMeasurements(before: ReturnType<typeof checkedComparisonReport>, after: ReturnType<typeof checkedComparisonReport>) {
  const signature = (rows: ToolReport[]) => JSON.stringify([...rows]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(({ id, mode, version }) => [id, mode, version ?? null]));
  return before.analysisScopeFingerprint === after.analysisScopeFingerprint
    && before.configurationFingerprint === after.configurationFingerprint
    && signature(before.tools) === signature(after.tools)
    && [...before.tools, ...after.tools].every(row => measured(row.status));
}
