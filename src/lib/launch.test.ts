import { describe, expect, it } from 'vitest';
import { parseLaunch } from './launch';

describe('launch parameters', () => {
  it('reads home-screen shortcuts', () => {
    expect(parseLaunch('?add=book')).toEqual({ type: 'book' });
    expect(parseLaunch('?add=spaceship')).toBeNull();
    expect(parseLaunch('')).toBeNull();
  });

  it('turns a shared link into a prefilled form', () => {
    expect(parseLaunch('?share_title=Dune%20review&share_url=https%3A%2F%2Fexample.com%2Fdune')).toEqual({
      title: 'Dune review', note: 'https://example.com/dune',
    });
    // Link inside text, no title
    expect(parseLaunch('?share_text=Great%20read%20https%3A%2F%2Fex.com%2Fa')).toEqual({
      title: 'Great read', note: 'https://ex.com/a',
    });
  });

  it('treats shared data as untrusted', () => {
    const r = parseLaunch('?share_title=' + encodeURIComponent('<b>x</b>\u0000\nline') + '&share_url=' + encodeURIComponent('javascript:alert(1)') + '&evil=1');
    expect(r).toEqual({ title: '<b>x</b> line' }); // plain text, rendered as text; bad URL dropped
    const long = parseLaunch('?share_title=' + 'x'.repeat(5000));
    expect(long?.title?.length).toBe(200);
  });
});
