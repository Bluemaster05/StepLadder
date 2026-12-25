/** A piece of a line that is all one color. `color` is a CSS color, or undefined for the default. */
export interface CodeToken {
  content: string;
  color?: string;
}

export type CodeLine = CodeToken[];

export interface ColorRequest {
  id: number;
  code: string;
  /** Decides the language. */
  path: string;
}

export interface ColorReply {
  id: number;
  /** Null when the language isn't known. */
  lines: CodeLine[] | null;
}

/** Longer files are shown without colors: a page can't hold that many colored pieces smoothly. */
export const MAX_COLORED_LENGTH = 100_000;
