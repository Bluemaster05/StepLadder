import { normalizeSql, QueryStats } from './queryStats';

describe('normalizeSql', () => {
  it('leaves names and placeholders alone', () => {
    const sql = 'select "s0"."id" from "step" as "s0" where "s0"."id" = ?';
    expect(normalizeSql(sql)).toBe(sql);
  });

  it('removes values filled in by query logging', () => {
    expect(
      normalizeSql(
        `select * from "user" as "u0" where "email" = 'it''s@me.edu' and "id" = 42 limit 1`,
      ),
    ).toBe(
      'select * from "user" as "u0" where "email" = ? and "id" = ? limit ?',
    );
    expect(normalizeSql(`update "a" set "b" = E'x\\'y\\\\z', "c" = 1`)).toBe(
      'update "a" set "b" = ?, "c" = ?',
    );
  });

  it('gives lists of any length the same SQL', () => {
    expect(normalizeSql('where id in (1, 2, 3)')).toBe(
      normalizeSql('where id in (?, ?)'),
    );
    expect(normalizeSql('insert into a values (?, ?), (?, ?), (?, ?)')).toBe(
      normalizeSql('insert into a values (?, ?), (?, ?)'),
    );
  });
});

describe('QueryStats', () => {
  it('counts parallel queries once in the database time', () => {
    const stats = new QueryStats();
    stats.add('a', 10, 110); // 100-110
    stats.add('b', 30, 125); // 95-125, around the first
    stats.add('c', 5, 200); // 195-200, on its own
    expect(stats.dbMs).toBe(35);
    expect(stats.count).toBe(3);
  });

  it('groups the same SQL, most total time first', () => {
    const stats = new QueryStats();
    stats.add('select * from a where id = 1', 4);
    stats.add('select * from b', 6);
    stats.add('select * from a where id = 2', 5);
    expect(stats.slowest()).toEqual([
      { sql: 'select * from a where id = ?', count: 2, totalMs: 9, maxMs: 5 },
      { sql: 'select * from b', count: 1, totalMs: 6, maxMs: 6 },
    ]);
  });

  it('ignores queries after the request is over', () => {
    const stats = new QueryStats();
    stats.close();
    stats.add('select 1', 5);
    expect(stats.count).toBe(0);
    expect(stats.dbMs).toBe(0);
  });
});
