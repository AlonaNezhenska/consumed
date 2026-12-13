import { describe, expect, it } from 'vitest';
import { signInWithCode } from './account.svelte';

describe('sign in with a code', () => {
  it('turns away anything that is not the digits from the email', async () => {
    for (const c of ['', 'abc123', '12 34', '12345678901']) expect(await signInWithCode('a@b.co', c)).toMatchObject({ ok: false });
  });
});
