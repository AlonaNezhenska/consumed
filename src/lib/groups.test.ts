import { afterEach, describe, expect, it } from 'vitest';
import {
  ConsumedDB, addItem, addToGroup, allGroups, combineGroups, createGroup, listGroups, purgeExpired, putGroups,
  removeFromGroup, renameGroup, setGroupCoverFrom, softDelete, splitGroup, ungroup,
} from './db';
import { cleanGroup, groupIndex, mergeGroups, settle, standStacks, suggestName, type Group } from './groups';
import { groupsFromFile, groupsToFile, previewImport, toExportWithCovers } from './portability';
import { parseSyncFile, toSyncFile } from './sync';

let n = 0;
const open: ConsumedDB[] = [];
const fresh = () => {
  const d = new ConsumedDB(`groups-${n++}`);
  open.push(d);
  return d;
};
afterEach(async () => {
  for (const d of open.splice(0)) await d.delete();
});

const add = (d: ConsumedDB, title: string) => addItem({ type: 'series', title, dateFinished: '2026-01-01' }, d);

describe('groups', () => {
  it('groups, splits, combines and ungroups without touching the items', async () => {
    const d = fresh();
    const [at, dl, fc, other] = await Promise.all(['Adventure Time', 'Distant Lands', 'Fionna and Cake', 'Steven Universe'].map((t) => add(d, t)));
    const g = await createGroup('Adventure Time', [at!.id, dl!.id, fc!.id], d);
    expect(g.itemIds).toEqual([at!.id, dl!.id, fc!.id]);

    // Divide: Fionna and Cake becomes its own group.
    const fcGroup = await splitGroup(g.id, [fc!.id], 'Fionna and Cake', d);
    expect((await d.groups.get(g.id))!.itemIds).toEqual([at!.id, dl!.id]);
    expect(fcGroup.itemIds).toEqual([fc!.id]);

    // Combine them back; the other group goes.
    await combineGroups(g.id, fcGroup.id, d);
    expect((await d.groups.get(g.id))!.itemIds).toEqual([at!.id, dl!.id, fc!.id]);
    expect((await d.groups.get(fcGroup.id))!.deletedAt).toBeDefined();

    // An item is in one group at a time: adding moves it.
    const su = await createGroup('Cartoons', [other!.id], d);
    await addToGroup(su.id, [dl!.id], d);
    expect((await d.groups.get(g.id))!.itemIds).toEqual([at!.id, fc!.id]);
    expect(groupIndex(await listGroups(d)).get(dl!.id)?.id).toBe(su.id);

    await renameGroup(g.id, '  Ooo  ', d);
    await setGroupCoverFrom(g.id, fc!.id, d);
    expect(await d.groups.get(g.id)).toMatchObject({ name: 'Ooo', coverFrom: fc!.id });
    // Taking the cover's member out drops the cover choice.
    await removeFromGroup(g.id, [fc!.id], d);
    expect((await d.groups.get(g.id))!.coverFrom).toBeUndefined();

    await ungroup(g.id, d);
    expect((await listGroups(d)).map((x) => x.name)).toEqual(['Cartoons']);
    expect(await d.items.count()).toBe(4);
  });

  it('a group left empty goes; deleted items keep their place until they are gone for good', async () => {
    const d = fresh();
    const a = await add(d, 'A');
    const b = await add(d, 'B');
    const g = await createGroup('AB', [a.id, b.id], d);
    await softDelete(b.id, d);
    expect((await d.groups.get(g.id))!.itemIds).toHaveLength(2);
    await d.items.update(b.id, { deletedAt: 1 });
    await purgeExpired(Date.now(), d);
    expect((await d.groups.get(g.id))!.itemIds).toEqual([a.id]);
    await removeFromGroup(g.id, [a.id], d);
    expect(await listGroups(d)).toEqual([]);
  });

  it('settles conflicts: the newer group keeps a shared item', () => {
    const g = (id: string, itemIds: string[], updatedAt: number): Group => ({ id, name: id, itemIds, createdAt: 0, updatedAt });
    const changed = settle([g('old', ['x', 'y'], 1), g('new', ['x'], 2), g('gone', ['z'], 1)], new Set(['x', 'y']), 5);
    expect(changed).toEqual([
      expect.objectContaining({ id: 'old', itemIds: ['y'] }),
      expect.objectContaining({ id: 'gone', deletedAt: 5 }),
    ]);
  });

  it('names a group after what the titles share', () => {
    expect(suggestName(['Adventure Time', 'Adventure Time: Distant Lands', 'Adventure Time: Fionna and Cake'])).toBe('Adventure Time');
    expect(suggestName(['Dune', 'Dune Messiah'])).toBe('Dune');
    expect(suggestName(['Advent', 'Adventure'])).toBe('Advent');
    expect(suggestName(['Arrival', 'Blade Runner'])).toBe('Arrival');
  });

  it('checks groups from files', () => {
    const ok = { id: 'abc-1', name: 'AT', itemIds: ['i1', 'I1', '../x'], createdAt: 1, updatedAt: 2, coverFrom: 'i1' };
    expect(cleanGroup(ok, () => null)).toEqual({ id: 'abc-1', name: 'AT', itemIds: ['i1'], createdAt: 1, updatedAt: 2, coverFrom: 'i1' });
    expect(cleanGroup({ ...ok, extra: 1 }, () => null)).toBeNull();
    expect(cleanGroup({ ...ok, name: '' }, () => null)).toBeNull();
    expect(cleanGroup({ ...ok, cover: 'javascript:x' }, () => null)).toBeNull();
    expect(cleanGroup({ ...ok, updatedAt: Date.now() + 9e9 }, () => null)).toBeNull();
  });

  it('merges groups by last write, like items', () => {
    const g = (updatedAt: number, name = 'G'): Group => ({ id: 'g', name, itemIds: ['a'], createdAt: 0, updatedAt });
    expect(mergeGroups([g(1)], [g(2, 'Remote')]).toSave[0]!.name).toBe('Remote');
    expect(mergeGroups([g(3, 'Local')], [g(2)])).toMatchObject({ toSave: [], remoteChanged: true });
  });

  it('travel in backups and sync files', async () => {
    const d = fresh();
    const a = await add(d, 'A');
    await createGroup('Mine', [a.id], d);
    const groups = await allGroups(d);
    const backup = JSON.stringify(await toExportWithCovers([a], new Date(), groups));
    const preview = previewImport(backup, []);
    expect(preview.ok && preview.groups.map((x) => x.name)).toEqual(['Mine']);
    const sync = parseSyncFile(JSON.stringify(await toSyncFile([a], new Date(), groups)));
    expect(sync.ok && sync.groups[0]!.itemIds).toEqual([a.id]);
    expect(groupsFromFile(await groupsToFile(groups, false))).toHaveLength(1);

    const e = fresh();
    await putGroups(groups, e);
    // The item isn't there, so the group has nothing in it and goes.
    expect(await listGroups(e)).toEqual([]);
  });
});

describe('where collections stand', () => {
  const g: Group = { id: 'g', name: 'G', itemIds: ['a', 'b', 'c', 'plan'], createdAt: 1, updatedAt: 1 };
  const shelf: Record<string, string> = { a: 'Romance', b: 'Drama', c: 'Romance', plan: '' };
  const shelfOf = (id: string) => shelf[id] ?? '';
  const finished = new Set(['a', 'b', 'c']);

  it('a stack on every shelf it has two or more finished things for; one alone stands as itself', () => {
    const at = standStacks([g], finished, finished, shelfOf);
    expect([...at].map(([lead, s]) => [lead, s.ids, s.part])).toEqual([['a', ['a', 'c'], true]]);
  });

  it('one whole stack when it all belongs on one shelf, or shelves are not by genre', () => {
    expect([...standStacks([g], finished, finished)]).toEqual([['a', { group: g, ids: g.itemIds, part: false }]]);
    const two = { ...g, itemIds: ['a', 'c', 'plan'] };
    expect([...standStacks([two], finished, finished, shelfOf)]).toEqual([['a', { group: two, ids: two.itemIds, part: false }]]);
  });

  it('filters change where a stack starts, not what it holds', () => {
    const at = standStacks([g], finished, new Set(['c']), shelfOf);
    expect([...at].map(([lead, s]) => [lead, s.ids])).toEqual([['c', ['a', 'c']]]);
  });

  it('a deleted collection stands nowhere', () => {
    expect(standStacks([{ ...g, deletedAt: 2 }], finished, finished, shelfOf).size).toBe(0);
  });
});
