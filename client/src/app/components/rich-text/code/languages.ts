import { bundledLanguagesInfo } from 'shiki/langs';

export interface CodeLanguage {
  /** Stored in the document and passed to Shiki */
  id: string;
  name: string;
  aliases: string[];
}

/** What Tab inserts in code blocks and code tabs. */
export const CODE_INDENT = '    ';

/** Listed first, and ranked first among equally good matches. */
const POPULAR = [
  'text', 'python', 'java', 'javascript', 'typescript', 'jsx', 'tsx', 'c', 'cpp', 'csharp', 'go',
  'rust', 'kotlin', 'swift', 'php', 'ruby', 'sql', 'html', 'css', 'json', 'yaml', 'shellscript',
  'powershell', 'markdown', 'docker',
];

function popularity(language: CodeLanguage): number {
  const index = POPULAR.indexOf(language.id);
  return index === -1 ? POPULAR.length : index;
}

/** Every language Shiki bundles plus plain text, the popular ones first. */
const LANGUAGES: CodeLanguage[] = [
  // COPY-AUDIT: claude-opus
  { id: 'text', name: 'Plain text', aliases: ['plaintext', 'txt'] },
  ...bundledLanguagesInfo.map(({ id, name, aliases }) => ({ id, name, aliases: aliases ?? [] })),
].sort((a, b) => popularity(a) - popularity(b) || a.name.localeCompare(b.name));

/** The language a stored id or alias refers to. No language means plain text. */
export function findLanguage(value: string): CodeLanguage | undefined {
  const key = value.trim().toLowerCase() || 'text';
  return LANGUAGES.find((language) => language.id === key || language.aliases.includes(key));
}

/** 0 exact, 1 starts with, 2 a word starts with, 3 contains; undefined when it doesn't match. */
function matchScore(text: string, query: string): number | undefined {
  const value = text.toLowerCase();
  if (value === query) return 0;
  if (value.startsWith(query)) return 1;
  if (value.split(/[^a-z0-9+#]+/).some((word) => word.startsWith(query))) return 2;
  if (value.includes(query)) return 3;
  return undefined;
}

/** Languages matching a search by id, name or alias, best first; all of them when it's empty. */
export function searchLanguages(query: string): CodeLanguage[] {
  const search = query.trim().toLowerCase();
  if (!search) return LANGUAGES;
  return (
    LANGUAGES.flatMap((language) => {
      const scores = [language.id, language.name, ...language.aliases]
        .map((text) => matchScore(text, search))
        .filter((score) => score !== undefined);
      return scores.length > 0 ? [{ language, score: Math.min(...scores) }] : [];
    })
      // Equal scores keep the popular-first order
      .sort((a, b) => a.score - b.score)
      .map(({ language }) => language)
  );
}
