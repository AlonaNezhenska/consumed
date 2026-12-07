import { describe, expect, it } from 'vitest';
import { parseHash } from './router.svelte';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('parseHash', () => {
  it('reads known routes', () => {
    expect(parseHash('')).toEqual({ name: 'list' });
    expect(parseHash('#/')).toEqual({ name: 'list' });
    expect(parseHash(`#/item/${id}`)).toEqual({ name: 'item', id, edit: false });
    expect(parseHash(`#/item/${id}/edit`)).toEqual({ name: 'item', id, edit: true });
    expect(parseHash('#/deleted')).toEqual({ name: 'deleted' });
    expect(parseHash('#/settings')).toEqual({ name: 'settings' });
    expect(parseHash('#/year')).toEqual({ name: 'year' });
  });

  it('treats anything else as the library', () => {
    expect(parseHash('#/item/<script>')).toEqual({ name: 'list' });
    expect(parseHash(`#/item/${id}/delete`)).toEqual({ name: 'list' });
    expect(parseHash('#/nope')).toEqual({ name: 'list' });
  });
});
