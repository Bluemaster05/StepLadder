/** A request's queries with the same SQL, added up. A high count is usually a query in a loop. */
export interface QueryGroup {
  sql: string;
  count: number;
  totalMs: number;
  maxMs: number;
}

// A request keeps the SQL of at most this many queries; the count and time cover them all
const MAX_RECORDED = 2000;
const MAX_GROUPS = 10;
const MAX_SQL_CHARS = 2000;

/**
 * The SQL without its values, so the same query groups together and no data is stored.
 * Values are normally ? already, but MikroORM fills them in when query logging is on.
 */
export function normalizeSql(sql: string): string {
  return (
    sql
      // Strings: E'...' escapes with a backslash, plain ones only by doubling the quote
      .replace(/\be'(?:[^'\\]|''|\\.)*'/gi, '?')
      .replace(/'(?:[^']|'')*'/g, '?')
      // Numbers, but not the ones in names like "t0" or $1
      .replace(/(?<![\w"$.])-?\d+(?:\.\d+)?\b(?!")/g, '?')
      // in (?, ?, ?) and multi-row inserts differ only in how many values they have
      .replace(/\?(?:\s*,\s*\?)+/g, '?, …')
      .replace(/(\([^()]*\))(?:\s*,\s*\1)+/g, '$1, …')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_SQL_CHARS)
  );
}

/** The database work done for one request. */
export class QueryStats {
  count = 0;
  private readonly queries: { sql: string; tookMs: number }[] = [];
  // When queries were running. Queries are added in the order they ended, so a new one can
  // only overlap the latest spans; merging them keeps parallel queries from counting twice
  private readonly spans: { start: number; end: number }[] = [];
  private closed = false;

  add(sql: string, tookMs: number, endedAt = Date.now()) {
    if (this.closed) return;
    this.count++;
    if (this.queries.length < MAX_RECORDED) this.queries.push({ sql, tookMs });
    let start = endedAt - tookMs;
    let last = this.spans.at(-1);
    while (last && last.end >= start) {
      start = Math.min(start, last.start);
      this.spans.pop();
      last = this.spans.at(-1);
    }
    this.spans.push({ start, end: endedAt });
  }

  /** Stop counting: work the request left running in the background isn't part of it. */
  close() {
    this.closed = true;
  }

  /** How long at least one query was running. */
  get dbMs(): number {
    return this.spans.reduce((sum, span) => sum + span.end - span.start, 0);
  }

  /** The SQL that took the most time in total, slowest first. */
  slowest(): QueryGroup[] {
    const groups = new Map<string, QueryGroup>();
    for (const { sql: raw, tookMs } of this.queries) {
      const sql = normalizeSql(raw);
      const group = groups.get(sql) ?? { sql, count: 0, totalMs: 0, maxMs: 0 };
      group.count++;
      group.totalMs += tookMs;
      group.maxMs = Math.max(group.maxMs, tookMs);
      groups.set(sql, group);
    }
    return [...groups.values()]
      .sort((a, b) => b.totalMs - a.totalMs || b.count - a.count)
      .slice(0, MAX_GROUPS);
  }
}
