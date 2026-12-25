# Rich Text

Step instructions, assignment overviews, grading notes and written answers are TipTap documents
stored as JSON. `RichTextEditor` writes them and `RichTextViewer` shows them; both live in
[client/src/app/components/rich-text/](../client/src/app/components/rich-text/) and share one list
of blocks, `extensions.ts`.

## Custom blocks

| Node | Attributes | What it is |
| --- | --- | --- |
| `codeBlock` | `language` | One snippet with syntax colors |
| `codeTabs` | `tabs: { label, language, code }[]` | Several files, one tab each |
| `image` | `src`, `alt`, `align`, `showCaption`, `border` | An image; the alt text can show as a caption. Readers click it to see it full size |
| `imageCarousel` | `images: { src, alt }[]`, `showCaptions` | Images one at a time, with arrows |
| `video` | `src`, `title` | A player for a video file on the web (`http(s)` link to an MP4 or WebM) |

Uploaded images are stored inside the document as `data:` URLs, so large ones make it large.

**Attributes are untrusted.** Students write documents that teachers open. Read attributes through
`nodeAttrs.ts`, which replaces malformed values and refuses image and video addresses that aren't
web links (or, for images, uploads).

## Syntax colors

[Shiki](https://shiki.style) colors the code in the browser, with the GitHub light and dark themes.
`code/highlighter.ts` loads Shiki the first time a page shows code, and each language the first time
it is used. Until then, and for unknown languages or very long code, the code shows plain.

Colors are never stored. Code blocks get them from a ProseMirror decoration plugin
(`code/highlightPlugin.ts`), and code tabs from `HighlightedCode`.

## Adding a block

1. Create the TipTap node and its React node view. The node view shows editing controls only when
   `editor.isEditable`, since the viewer uses the same one.
2. Add it to `extensions.ts` and give it a button in `EditorToolbar.tsx`.
3. If its content is in attributes rather than text, add it to `isRichTextEmpty` (client,
   `content-editor/types.ts`) **and** `hasRichTextContent` (server, `submissionFiles.ts`).
   Otherwise an answer with only that block is refused as empty.
4. In node views, edit text through `useDraft` so the caret doesn't jump, and stop Enter in
   single-line inputs, which would submit the form around the editor.
