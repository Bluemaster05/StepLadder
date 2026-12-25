// The editor library is about a third of the JavaScript of the pages that use it, so it is
// loaded apart from them, when there is rich text to show or write.
export const loadRichTextContent = () => import('./RichTextContent');
export const loadRichTextEditor = () => import('./RichTextEditor').then((module) => module.RichTextEditor);

/** Starts loading it, for pages that nearly always need it once their data arrives. */
export function preloadRichText(): void {
  // Showing the text tries again, and reports it if it still fails
  loadRichTextContent().catch(() => undefined);
}
