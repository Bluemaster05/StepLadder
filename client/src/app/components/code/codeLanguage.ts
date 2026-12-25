/** File names and extensions that aren't a language's own name or alias in Shiki. */
const BY_NAME: Record<string, string> = {
  dockerfile: 'docker',
  makefile: 'make',
  gemfile: 'ruby',
  rakefile: 'ruby',
  '.bashrc': 'bash',
  '.gitignore': 'ini',
  '.env': 'dotenv',
};
const BY_EXTENSION: Record<string, string> = {
  h: 'c',
  cc: 'cpp',
  cxx: 'cpp',
  hh: 'cpp',
  hpp: 'cpp',
  hxx: 'cpp',
  htm: 'html',
  svg: 'xml',
  gradle: 'groovy',
  pyw: 'python',
  ex: 'elixir',
  exs: 'elixir',
  pl: 'perl',
  jsonl: 'json',
  cfg: 'ini',
  conf: 'ini',
};

/** What to ask Shiki for: a language's id or alias, or an extension it may not know. */
export function codeLanguage(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  if (Object.hasOwn(BY_NAME, name)) return BY_NAME[name];
  const extension = name.slice(name.lastIndexOf('.') + 1);
  return Object.hasOwn(BY_EXTENSION, extension) ? BY_EXTENSION[extension] : extension;
}
