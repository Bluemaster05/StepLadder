/** Finds what students keep getting wrong from the feedback their attempts got. */

export interface FeedbackRow {
  userId: number;
  /** When it was handed in, in milliseconds since 1970. */
  at: number;
  isFullScore: boolean;
  html: string;
}

export interface FeedbackTheme {
  text: string;
  students: number;
  attempts: number;
  unresolved: number;
}

const MAX_THEMES = 12;
const MAX_LINE_LENGTH = 240;
/** A line this common on perfect attempts isn't about losing points. */
const MAX_FULL_SCORE_SHARE = 0.1;

const BLOCK_END =
  /<\/(?:p|li|div|h[1-6]|tr|pre|ul|ol|table|blockquote)>|<br\s*\/?>/gi;
// Graders put what this student's code did in these ("got 12"), which differs for everyone
const PERSONAL = /<(em|small|i)\b[^>]*>[\s\S]*?<\/\1>/gi;
const TAG = /<[^>]*>/g;
const PASSED_MARK = /^[✅✓✔☑🟢]/u;
const FAILED_MARK = /^[❌✗✘✖×]\s*/u;
/** "Passed 3 of 5 tests", "Score: 4/10": the grade again, not a reason. */
const SCORE_LINE = /^\D{0,40}\d+(?:\.\d+)?\s*(?:\/|of|out of)\s*\d+/i;

const ENTITIES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
  '&amp;': '&',
};

/** The lines of a piece of feedback that could say what went wrong, each one once. */
export function feedbackLines(html: string): string[] {
  const lines = html
    .replace(PERSONAL, ' ')
    .replace(BLOCK_END, '\n')
    .replace(TAG, ' ')
    .replace(/&(?:lt|gt|quot|#39|nbsp|amp);/g, (entity) => ENTITIES[entity])
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(
      (line) =>
        line.length > 2 && !PASSED_MARK.test(line) && !SCORE_LINE.test(line),
    )
    .map((line) => line.replace(FAILED_MARK, ''))
    .map((line) =>
      line.length > MAX_LINE_LENGTH
        ? `${line.slice(0, MAX_LINE_LENGTH - 1)}…`
        : line,
    );
  return [...new Set(lines)];
}

/** The feedback lines most students lost points with. One student's typo isn't a theme. */
export function feedbackThemes(rows: readonly FeedbackRow[]): FeedbackTheme[] {
  const lost = new Map<string, { students: Set<number>; attempts: number }>();
  const onFullScore = new Map<string, number>();
  const newest = new Map<number, { at: number; lines: Set<string> }>();
  let fullScores = 0;

  for (const row of rows) {
    const lines = feedbackLines(row.html);
    const latest = newest.get(row.userId);
    if (!latest || row.at >= latest.at) {
      newest.set(row.userId, {
        at: row.at,
        lines: new Set(row.isFullScore ? [] : lines),
      });
    }
    if (row.isFullScore) fullScores += 1;
    for (const line of lines) {
      if (row.isFullScore) {
        onFullScore.set(line, (onFullScore.get(line) ?? 0) + 1);
        continue;
      }
      const theme = lost.get(line) ?? { students: new Set(), attempts: 0 };
      theme.students.add(row.userId);
      theme.attempts += 1;
      lost.set(line, theme);
    }
  }

  return [...lost]
    .filter(
      ([line, { students }]) =>
        students.size >= 2 &&
        (onFullScore.get(line) ?? 0) <= fullScores * MAX_FULL_SCORE_SHARE,
    )
    .map(([text, { students, attempts }]) => ({
      text,
      students: students.size,
      attempts,
      unresolved: [...students].filter((id) => newest.get(id)?.lines.has(text))
        .length,
    }))
    .sort((a, b) => b.students - a.students || b.attempts - a.attempts)
    .slice(0, MAX_THEMES);
}
