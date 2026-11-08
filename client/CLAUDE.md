@AGENTS.md
# Landing Page Redesign

## Goal
Completely redesign the visual layout, styling, and copy structure of the
landing page at `[path/to/page]`. All existing backend functionality must
keep working exactly as it does today.

## Stack
**Frontend (the only part you may edit)**
- React + Next.js + TypeScript
- `openapi-fetch`: typed API client generated from the backend's OpenAPI schema
- `tiptap`: rich text editor
- Styling: [Tailwind / CSS modules / styled-components]
- Package manager: [npm / pnpm]
- Dev: `[npm run dev]` | Build: `[npm run build]`
- Tests/lint: `[npm test]`, `[npm run lint]`, `[npm run typecheck]`

**Backend (out of scope, do not touch)**
- Node.js + NestJS + TypeScript, PostgreSQL, MikroORM
- bullmq job queue + dockerode/Docker for autograding
- Nothing under `[backend directory]` may be modified for this redesign.

## Rules: DO NOT CHANGE (integration contract)
Treat these as frozen. If a redesign seems to require changing one,
STOP and ask me first.

### Files off-limits
- The entire backend: `[backend directory]`
- The openapi-fetch client setup: `[lib/api.ts or wherever createClient is called]`
- Generated API types/schema (e.g. `[schema.d.ts]`). Never hand-edit them and never run the codegen command unless I ask.
- `[app/api/** or pages/api/**]` if the Next.js app has its own route handlers
- `[services/**]`, `[hooks that wrap API calls]`
- `[.env*]`, `[middleware.ts]`, auth config
- Any file containing fetch/axios/mutation logic unless it is purely visual

### Endpoints used by this page
| Purpose | Method | URL | Called from |
|---|---|---|---|
| [Newsletter signup] | POST | `/api/subscribe` | `components/SignupForm.tsx` |
| [Contact form] | POST | `/api/contact` | `components/ContactForm.tsx` |
(fill in all of them)

### Request/response contract
- `/api/subscribe` expects: `{ email: string }` -> returns `{ success: boolean, error?: string }`
- Required headers / CSRF / auth: [describe]

### Interactive elements tied to endpoints
If any button, link, form, toggle, menu item, or other element looks like it
triggers or points to a backend endpoint (an `onClick` that calls the API
client, a form submit, a mutation hook, a link to an API route), do not guess
what it does or how it is wired. Stop and ask me. In your question include:
- The element and where it lives (file and component)
- The endpoint you think it calls (method + path), or that you can't tell
- What you need from me: the expected request/response, or a request that I call the endpoint and share the result

Rules:
- Never send a request to an endpoint yourself (dev server, curl, scripts, tests against the real backend) unless I explicitly approve it. Some endpoints change data or start jobs, such as the autograding queue. Ask me to call it and report back instead.
- Do not invent endpoints, and do not wire a new or redesigned button to an endpoint that isn't in the inventory. If the new design needs a backend action that doesn't exist, ask.
- If the redesign removes, merges, or moves one of these elements, list it in your report and confirm with me before doing it.
- Record every such element in `INTEGRATION_INVENTORY.md` with a "confirmed by me: yes/no" column. Anything marked "no" gets asked about before you change it.

### API client (openapi-fetch)
- Every backend call goes through the existing typed client. Keep using it. Do not replace calls with raw `fetch`/`axios` or create a second client.
- Keep the same path strings, HTTP methods, `params`/`query`/`body` shapes, and response handling (`data` vs `error`).
- When moving a call into a new component, move the call and its handler as-is. Only change the markup around it.
- The generated types are the contract: if `typecheck` reports an error on an API call, the redesign broke something. Fix your code, never the types.
- Keep any auth/session handling (tokens, cookies, middleware) exactly as is.

### Rich text editor (tiptap)
- Do not change the editor's extensions, schema, `content` format (HTML or JSON), or `onUpdate`/`onChange` handlers. Saved content must load and save exactly as before.
- Restyle only through CSS (the `.tiptap` / `.ProseMirror` classes and the toolbar markup). Keep toolbar buttons wired to the same editor commands.
- Keep the editor mounted the same way in Next.js (e.g. `'use client'`, `immediatelyRender`, dynamic import) so you don't introduce hydration errors.
- The editor must still look right in both light and dark mode using the palette tokens.

### Next.js notes
- Keep `'use client'` / server component boundaries as they are. Don't move data fetching or hooks across them.
- Don't change route paths, `next.config`, or environment variable names.
- Use `next/image` and `next/font` the way the project already does.

### DOM hooks that must be preserved
- Form field `name` attributes: `email`, `message`, ...
- IDs/classes/data attributes that JS or tests rely on: `#signup-form`, `[data-testid="..."]`
- Form `action`/`method`, input `type` and `required`/`pattern` validation
- Event handlers: `onSubmit={handleSubmit}`, etc. Keep the handler wiring intact

### Behavior that must remain
- Loading, success, and error states for each form/request
- Redirects after success (`/thank-you`)
- Analytics/tracking calls: [list]
- Environment variables read by the page: [list]

## What you MAY change
- Layout, spacing, typography, colors, animations, imagery
- Component structure and markup, as long as the hooks above survive
- Copy and section order (keep all required legal/consent text)
- CSS/Tailwind classes, new presentational components

## Design direction: Stepladder brand

### Tone
Calm, confident, encouraging, and approachable. Simple and technical with a
little playfulness. Clear language, never jargon or hype.

Motto: "Run and grade code with confidence. One step at a time." It reinforces
steady progress and makes learning and teaching feel manageable. Use it where
it fits (for example as the hero subline). Don't change its wording.

Copy rules: short, plain sentences. No buzzwords, hype, or superlatives.

### Typography
| Use | Font | Weight |
|---|---|---|
| Headlines | Poppins | Medium (500) |
| Body text, navigation, buttons | DM Sans | as already used in the project |
| Small labels and technical details | IBM Plex Mono | Regular (400) |
| Wordmark | Hammersmith One | Regular (400) |

- Use only these four typefaces. Hammersmith One is for the wordmark only (in lavender, `--primary`).
- Load fonts with the project's existing method (e.g. `next/font`). Expose them as CSS variables: `--font-heading`, `--font-body`, `--font-mono`, `--font-wordmark`.
- Use IBM Plex Mono for things like badges, eyebrow labels, and technical details, not for body copy.

### Layout and style
- Centered variation: oversized messaging, generous whitespace, and subtle playful details.
- Minimal decoration. Thin intersecting lines.
- Visually consistent with the existing Stepladder dashboards (components, spacing, radii, control styles).
- Keep playful details small and quiet.

### References (attach or link before Step 2)
- Existing Stepladder dashboards: [path or link]. For visual consistency.
- Login reference: [path or link]. For thin intersecting lines and minimal decoration.
- Notion reference: [path or link]. For the centered layout, oversized messaging, whitespace, and subtle playful details.
- Target design: [image]

### Requirements
- Responsive (mobile/tablet/desktop) and accessible (WCAG AA, visible labels, focus states).

## Color palette (required)
Use ONLY these colors for the redesign. Support both light and dark mode.

| Color role | Light mode | Dark mode |
|---|---|---|
| Page background | `#FAF7F2` warm ivory | `#181D22` charcoal |
| Cards & surfaces | `#FFFCF8` soft cream | `#232A2F` slate |
| Primary text | `#14191E` near-black | `#FAF7F2` warm white |
| Secondary text | `#625F5C` warm gray | `#B6BEC4` cool gray |
| Primary buttons & logo | `#AB89F1` lavender | `#AB89F1` lavender |
| Accent text, icons & lines | `#7351A8` deep purple | `#AB89F1` lavender |
| Tinted panels & badges | `#EAE1F7` pale lilac | `#3A304A` muted plum |
| Borders & subtle lines | `#D7D0C8` warm gray | `#3B434A` slate gray |
| Inset controls & table headers | `#F0EBE4` warm beige | `#14191E` deep charcoal |

Also: the hero background is the same as the page background in each theme
(`#FAF7F2` light, `#181D22` dark). The hero headline is `#14191E` in light
mode and pure white `#FFFFFF` in dark mode. Primary button labels stay dark
(`#14191E`) in both themes.

### Define as tokens, never hard-code
Declare the palette once as CSS variables (or in the Tailwind theme) and
reference the tokens everywhere. No raw hex values inside components.

```css
:root {
  --bg: #FAF7F2;
  --surface: #FFFCF8;
  --text: #14191E;
  --text-muted: #625F5C;
  --primary: #AB89F1;
  --accent: #7351A8;
  --tint: #EAE1F7;
  --border: #D7D0C8;
  --inset: #F0EBE4;
  --on-primary: #14191E;      /* primary button labels, both themes */
  --hero-headline: #14191E;   /* hero headline (light mode) */
  --hero-line: #D7D0C8;       /* hero thin lines (light mode) */
  --hero-mark: #7351A8;       /* hero markers + step outlines (light mode) */
  color-scheme: light;
}

/* Dark mode is switched by the data-theme attribute on <html>.
   Do NOT use prefers-color-scheme or a .dark class for the palette. */
:root[data-theme="dark"] {
  --bg: #181D22;
  --surface: #232A2F;
  --text: #FAF7F2;
  --text-muted: #B6BEC4;
  --primary: #AB89F1;
  --accent: #AB89F1;
  --tint: #3A304A;
  --border: #3B434A;
  --inset: #14191E;
  --hero-headline: #FFFFFF;
  --hero-line: #FFFFFF;
  --hero-mark: #AB89F1;
  color-scheme: dark;         /* native inputs, scrollbars */
}
```

If using Tailwind, map these variables in `tailwind.config` (e.g. `bg-bg`,
`bg-surface`, `text-muted`, `bg-primary`, `text-accent`, `bg-tint`).

### Usage rules
- Page background uses `--bg`. Cards, forms, modals, and nav use `--surface`.
- Headings and body copy use `--text`. Captions, helper text, and placeholders use `--text-muted`.
- Primary buttons and the logo use `--primary`. Button labels use `--on-primary` (`#14191E`) in BOTH themes, since white on lavender fails contrast. Do not use white text on lavender.
- Links, icons, and emphasized lines use `--accent`.
- Subtle borders, card outlines, and dividers use `--border`.
- Inset controls (inputs, selects, search fields, toggles) and table headers use `--inset`. In dark mode this is darker than the surface, so controls read as recessed. Keep a visible `--border` or focus ring so they stay easy to find.
- The hero headline uses `--hero-headline` (`#14191E` in light mode, `#FFFFFF` in dark mode). Use it only for the hero headline; all other text uses `--text`.
- The hero background is the page background (`--bg`) in each theme. See "Hero section (canvas)" below.
- Badges, callouts, and highlighted sections use `--tint`, with `--text` or `--accent` for the text inside.
- Do NOT use lavender `#AB89F1` as text on light backgrounds. It is too low-contrast. Use `--accent` (`#7351A8`) there.
- Keep a visible focus ring on every interactive element using `--accent`.
- Gradients, if used, must stay within palette colors.

### Hero section (canvas)
The hero is line-accented, on a flat, solid background: `--bg` in each theme
(`#FAF7F2` light, `#181D22` dark), the same as the page. No gradient and no
image. It has thin diagonal and vertical lines, small intersection markers,
and ascending step outlines that suggest structure, momentum, and progress.
They support the headline and must never compete with it.

**Known problem:** the hero canvas currently draws only white lines, which
would nearly vanish on the light-mode ivory background. Fix it by making the
drawing colors theme-aware:
- Light mode: thin lines use `--hero-line` (`#D7D0C8`); intersection markers and step outlines use `--hero-mark` (`#7351A8`).
- Dark mode: keep the current white lines (`--hero-line`) at their current opacity; markers and step outlines use `--hero-mark` (`#AB89F1`).
- Read these colors from the CSS variables (`getComputedStyle(document.documentElement)`) at draw time, and redraw when `data-theme` changes (a `MutationObserver` on the attribute, or the project's existing theme hook). No hard-coded hex values inside the canvas code.
- The ONLY change allowed to the canvas code is where its line and marker colors come from. Leave geometry, animation, resize handling, and cleanup as they are. If the lines are still hard to see, or the layout needs a bigger change, ask me first.
- The headline uses `--hero-headline`. Keep the lines subtle enough that the headline stays the focus.
- No gradients, images, or overlays on the hero background.
- Nav, logo, and other elements over the hero use the normal tokens for the current theme.

### Colors not in the palette
The palette has no error, success, or warning colors. For form validation and
status states, keep the colors the site already uses for those, or ask me
before adding new ones. Do not remove or hide error/success states to make the
design look cleaner.

### Theme switching
- Dark mode is driven by `[data-theme="dark"]` on the `<html>` element. Light is the default (no attribute, or `data-theme="light"`). Do not use `prefers-color-scheme` media queries or a `.dark` class for the palette.
- Do not change how the theme is set or persisted (the toggle's logic, storage, and any script that sets the attribute before first paint). Restyle the toggle only.
- If Tailwind is used, point its dark variant at the attribute: `darkMode: ['selector', '[data-theme="dark"]']` (v3.4+), or in v4: `@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));`. Prefer the palette tokens over `dark:` utilities so colors switch automatically.
- Test every section in both modes. No hard-coded light-only backgrounds, images with white boxes, or text that disappears in dark mode.
- Logos and images need a dark-mode-safe treatment (transparent background or an alternate asset).

## Workflow (follow in order)
1. **Audit first.** Before editing, produce `INTEGRATION_INVENTORY.md`:
   every fetch/API call, form, handler, env var, and DOM hook on the page.
   Stop and wait for my review.
2. **Plan.** Short plan of the new structure, the token setup, and which components change.
3. **Set up tokens** (palette variables for light and dark) before restyling anything.
4. **Implement** in small steps on a new branch `redesign/landing`.
5. **Verify after each step** (see below).
6. **Report.** Summarize changes and confirm each endpoint in the inventory is still wired.

## Verification (required before saying "done")
- [ ] `[npm run typecheck]`, `[npm run lint]`, `[npm run build]` all pass with no new warnings
- [ ] `git diff` shows no changes to off-limits files
- [ ] Every endpoint in the inventory is still called with the same method, URL, and payload shape
- [ ] Each form submits successfully in the dev server (happy path + error path)
- [ ] No console errors in the browser
- [ ] Existing tests pass; add tests for any form you touched
- [ ] Search the changed files for raw hex values; only the token definitions may contain them
- [ ] Every section checked visually in both light and dark mode, at mobile and desktop widths
- [ ] Text and button contrast meets WCAG AA in both modes
- [ ] Hero canvas lines, markers, step outlines, and headline are clearly visible in both light and dark mode, and redraw correctly when the theme is toggled
- [ ] Only the four specified typefaces are used, at the specified weights, with no layout shift on load

## When unsure
Ask. Do not guess about endpoints, payload shapes, or field names.
Never mock, stub, or remove a backend call to make something work.
If a button, form, or link seems tied to an endpoint, ask me before touching it or calling it.
Never introduce colors outside the palette without asking.