import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { addItem, getItem, setStatus } from './db';
import { today } from './model';

describe('changing status', () => {
  const start = () => addItem({ type: 'movie', title: 'Alien', status: 'finished', dateFinished: '2024-03-02', tags: ['space'], rating: 4 });

  it('keeps the day you finished it when you go back to it', async () => {
    const a = await start();
    expect((await setStatus(a.id, { status: 'revisiting' }))!.saved.dateFinished).toBe('2024-03-02');
    expect((await setStatus(a.id, { status: 'finished' }))!.saved.dateFinished).toBe('2024-03-02');
  });

  it('undo puts back status, date and rating, and touches nothing else', async () => {
    const a = await start();
    const r = (await setStatus(a.id, { status: 'abandoned', rating: 1 }))!;
    expect(r.saved).toMatchObject({ status: 'abandoned', rating: 1, dateFinished: today(), tags: ['space'] });
    expect(r.saved.animated).toBeUndefined();
    await r.undo();
    expect(await getItem(a.id)).toMatchObject({ status: 'finished', rating: 4, dateFinished: '2024-03-02', tags: ['space'] });
  });
});
