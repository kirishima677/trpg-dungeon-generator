import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import YAML from 'yaml';
import { root, finding } from './core.mjs';

// Independent contract shared by the runner's registry check and the CI matrix check.
const requiredGroupNames = ['code', 'tests', 'regression', 'build', 'browser', 'docs'];

export function hasRequiredQualityGroups(groups) {
  if (!Array.isArray(groups)) return false;
  const actual = new Set(groups);
  return groups.length === requiredGroupNames.length && requiredGroupNames.every(name => actual.has(name));
}

export function checkWorkflows(base = root) {
  const directory = resolve(base, '.github/workflows');
  const findings = [];
  const add = (path, ruleId, message) =>
    findings.push(
      finding({
        tool: 'workflow',
        ruleId,
        path,
        message,
        identity: message,
        severity: 'high',
        gate: 'mandatory',
      }),
    );
  if (!existsSync(directory)) {
    add('.github/workflows', 'missing-workflows', 'Workflow directory absent');
    return findings;
  }
  for (const name of readdirSync(directory).filter((p) => /\.ya?ml$/.test(p))) {
    const path = '.github/workflows/' + name;
    const doc = YAML.parseDocument(readFileSync(resolve(base, path), 'utf8'));
    if (doc.errors.length) {
      add(path, 'invalid-yaml', doc.errors.map(String).join(';'));
      continue;
    }
    const data = doc.toJS();
    if (data.permissions?.contents !== 'read')
      add(path, 'workflow-permissions', 'Top-level contents: read is required');
    if (data.on?.pull_request_target || data.on?.schedule)
      add(
        path,
        'unsafe-trigger',
        'No high-privilege PR trigger or unrequested schedule',
      );
    for (const [key, job] of Object.entries(data.jobs ?? {})) {
      if (job['continue-on-error']) add(path, 'hidden-job-failure', key);
      for (const step of job.steps ?? []) {
        if (step['continue-on-error']) add(path, 'hidden-step-failure', key);
        if (
          step.uses &&
          !step.uses.startsWith('./') &&
          !/^[\w/-]+@[a-f0-9]{40}$/.test(step.uses)
        )
          add(path, 'unpinned-action', step.uses);
      }
    }
    if (name === 'ci.yml') {
      for (const trigger of [
        'pull_request',
        'push',
        'merge_group',
        'workflow_dispatch',
      ])
        if (!Object.hasOwn(data.on ?? {}, trigger))
          add(path, 'missing-trigger', trigger);
      if (data.on?.pull_request?.paths || data.on?.push?.paths)
        add(
          path,
          'required-path-filter',
          'Required checks must always be emitted',
        );
      const groups = data.jobs?.checks?.strategy?.matrix?.group;
      if (!hasRequiredQualityGroups(groups))
        add(
          path,
          'missing-required-group',
          'All local gate groups must run in the CI matrix',
        );
      if (
        data.jobs?.gate?.name !== 'Quality Gate' ||
        data.jobs.gate.if !== 'always()' ||
        !data.jobs.gate.needs?.includes('checks')
      )
        add(
          path,
          'invalid-aggregate',
          'Quality Gate must always aggregate checks',
        );
      if (
        !(data.jobs?.gate?.steps ?? []).some(
          (s) =>
            s.run === 'test "$RESULT" = success' &&
            s.env?.RESULT === '${{ needs.checks.result }}',
        )
      )
        add(
          path,
          'aggregate-failure-policy',
          'Aggregate must reject failed/cancelled/skipped checks',
        );
    } else if (!Object.hasOwn(data.on ?? {}, 'workflow_dispatch'))
      add(path, 'missing-dispatch', 'Optional audit must be manually callable');
  }
  return findings;
}
