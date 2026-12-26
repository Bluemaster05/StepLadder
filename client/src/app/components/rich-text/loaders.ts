// The editor library is about a third of the JavaScript of the pages that use it, so it is
// loaded apart from them, when there is rich text to show or write.
let richTextContent: typeof import('./RichTextContent').default | null = null;
export const loadRichTextContent = async () => {
  const loaded = await import('./RichTextContent');
  richTextContent = loaded.default;
  return loaded;
};
/** The component once it's loaded. Rendering it straight away skips a frame with nothing in it. */
export const loadedRichTextContent = () => richTextContent;

export const loadRichTextEditor = () => import('./RichTextEditor').then((module) => module.RichTextEditor);

/** Starts loading it, for pages that nearly always need it once their data arrives. */
export function preloadRichText(): void {
  // Showing the text tries again, and reports it if it still fails
  loadRichTextContent().catch(() => undefined);
}
