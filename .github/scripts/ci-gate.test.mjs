import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkResults } from './ci-gate.mjs';

function docsOnly() {
  return {
    changes: { result: 'success', outputs: { backend: 'false', frontend: 'false', infra: 'false' } },
    backend: { result: 'skipped' },
    frontend: { result: 'skipped' },
    infra: { result: 'skipped' },
  };
}

test('accepts docs-only, partial and full runs', () => {
  const jobs = docsOnly();
  checkResults(jobs);
  for (const name of ['frontend', 'infra', 'backend']) {
    jobs.changes.outputs[name] = 'true';
    jobs[name].result = 'success';
    checkResults(jobs);
  }
});

test('rejects failed change detection and missing or invalid filters', () => {
  const jobs = docsOnly();
  jobs.changes.result = 'failure';
  assert.throws(() => checkResults(jobs), /changes/);
  jobs.changes.result = 'success';
  for (const value of [undefined, '', 'unexpected']) {
    jobs.changes.outputs.backend = value;
    assert.throws(() => checkResults(jobs), /backend/);
  }
});

test('rejects failed, cancelled, missing or skipped selected jobs', () => {
  for (const name of ['backend', 'infra', 'frontend']) {
    const jobs = docsOnly();
    jobs.changes.outputs[name] = 'true';
    for (const result of ['failure', 'cancelled', 'skipped']) {
      jobs[name].result = result;
      assert.throws(() => checkResults(jobs), new RegExp(name));
    }
    delete jobs[name];
    assert.throws(() => checkResults(jobs), new RegExp(name));
  }
});
