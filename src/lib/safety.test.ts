/**
 * A lint-style guard: user and imported text must only ever be rendered as
 * text. This fails the test run if anyone adds raw HTML rendering.
 */
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob(['/src/**/*.svelte', '/src/**/*.ts', '!/src/**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const UNSAFE = [/\{@html\b/, /\.innerHTML\b/, /\.outerHTML\s*=/, /insertAdjacentHTML/, /document\.write\b/, /\beval\s*\(/, /new Function\s*\(/];

describe('no raw HTML rendering', () => {
  it('scans the app source', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
  });

  it('source has no innerHTML, {@html}, eval or similar', () => {
    const hits = Object.entries(sources).flatMap(([file, text]) =>
      text.split('\n').flatMap((line, i) => (UNSAFE.some((re) => re.test(line)) ? [`${file}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
