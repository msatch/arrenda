export function checkResults({ changes, ...jobs }) {
  if (changes?.result !== 'success') {
    throw new Error('changes must succeed before package checks can be evaluated');
  }

  for (const name of ['backend', 'frontend', 'infra']) {
    const selected = changes.outputs?.[name];
    if (selected !== 'true' && selected !== 'false') {
      throw new Error(`Invalid change filter for ${name}: ${selected}`);
    }
    const expected = selected === 'true' ? 'success' : 'skipped';
    const result = jobs[name]?.result;
    if (result !== expected) {
      throw new Error(`${name}: expected ${expected}, got ${result}`);
    }
  }
}
