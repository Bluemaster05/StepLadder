# Integration Inventory: Landing Page

Step 1 audit for the landing page redesign (contract: [CLAUDE.md](CLAUDE.md)).
Static read of the code only. No source files were edited and no endpoints were called.

**Audited branch:** `shinny-ui` at `60e5516`

## Summary

Original audit: the landing page made **no backend calls** and had no forms, mutations, tiptap
editor, analytics, or session handling.

After the redesign (`redesign/landing`), its only backend call is `POST /api/auth/logout`, when a
signed-in visitor clicks "Log out". Page load still makes no API calls. Sections 1 to 8 describe
the original page; sections 3 and 10 to 13 cover the changes.

### Files in scope

`client/src/landing` and `src/page.tsx` do not exist. The audit used these paths instead:

| File | Role | Boundary |
|---|---|---|
| `src/app/page.tsx` | Route `/`, page markup and copy | Server component |
| `src/app/landing/landing.module.css` | Page styles | n/a |
| `src/app/landing/CubeLinesCanvas.tsx` | Animated hero background | `'use client'` |
| `src/app/landing/CubeLinesCanvas.module.css` | Canvas styles | n/a |
| `src/app/components/header/header.tsx` | Nav, **shared with login and register** | Server by default, no directive |
| `src/app/components/header/header.module.css` | Nav styles, **shared** | n/a |

Rendered around the page, but not part of it: `src/app/layout.tsx`, `src/app/ThemeScript.tsx`,
`src/app/fonts.ts`, `src/app/globals.css`, `src/proxy.ts`.

## 1. openapi-fetch calls

**None on this page.** The import tree of `page.tsx` is `Header`, `CubeLinesCanvas`, and CSS
modules. It never reaches `src/lib/api/client-settings/client.ts`, so the CSRF and token
refresh logic does not run here either.

In production, `next/link` may prefetch `/register` and `/login` when the links are visible.
Those requests go to the Next.js server, not the NestJS API.

### Downstream calls (not called from this page)

These sit behind the header links. Listed so the links stay pointed at working flows.

| Reached through | Method | Path | Body | Called from | On success |
|---|---|---|---|---|---|
| `/login` | POST | `/api/auth/login` | `{ email, password }` | `login()` in `src/lib/api/auth.api.ts:8`, via `useLogin` | `window.location.href = "/dashboard"` |
| `/register` | POST | `/api/auth/register` | `{ email, password, firstName, lastName }` | `register()` in `src/lib/api/auth.api.ts:87`, via `useRegister` | Logs in, then `/dashboard`, or `/login` if that login fails |

## 2. Forms, submit handlers, mutation hooks

**None on this page.** No `<form>`, `onSubmit`, `useMutation`, or `useQuery`. The login and
register forms live on their own routes and are out of scope.

## 3. Interactive elements

| Element | Location | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| "StepLadder" logo link | `header.tsx:14` | Navigates to `/` | None found | yes |
| "Create account" link | `header.tsx:19` | Navigates to `/register` | None directly; destination uses `POST /api/auth/register` | yes |
| "Log In" link | `header.tsx:22` | Navigates to `/login` | None directly; destination uses `POST /api/auth/login` | yes |
| Hero canvas pointer and touch tracking | `CubeLinesCanvas.tsx:48-69` | Tilts the animation only | None found | yes |

The three feature cards in `page.tsx:23-43` are static text with a CSS hover effect, and
the page has no buttons or menus.

### Planned elements (from review, not built)

| Element | Shown to | Action | Endpoint | Confirmed by me |
|---|---|---|---|---|
| "My Account" button with profile icon | Signed-in visitors, replacing "Create account" | Navigates to `/dashboard` | None directly; `/dashboard` uses `GET /api/auth/profile` | yes |
| "Log out" button | Signed-in visitors, replacing "Log In" | Logs out, then reloads `/` | `POST /api/auth/logout` through `logout()` in `auth.api.ts:29`, no body | yes |
| Sign-in check for the header | All visitors to `/` | `page.tsx` reads the auth cookies on the server and chooses the nav | None | yes |
| Theme toggle | All visitors to `/` | Existing `ThemeToggle`, restyled only | None; uses `data-theme` and `localStorage["theme"]` | yes |
| Header "Get started" (was "Create account"), "Log in" | Signed-out visitors | Navigates to `/register`, `/login` | None directly | no |
| Hero and final "Create an account" | Signed-out visitors | Navigates to `/register` | None directly | no |
| Hero and final "Go to dashboard" | Signed-in visitors | Navigates to `/dashboard` | None directly | no |
| Final "Already have an account? Log in" | Signed-out visitors | Navigates to `/login` | None directly | no |
| FAQ accordion | All visitors | Native `<details>`, no script | None | no |

As built, the "Log out" handler is `useLogout` (`src/lib/hooks/useLogout.ts`), called from
`src/app/SignedInNavContainer.tsx`. The form of "Sign-in check" is `page.tsx` passing `isSignedIn`
to `LandingView` and the container as a `signedInNav` slot to `Header`.

## 4. Tiptap

**Not used on this page.** Tiptap is imported only in `src/app/components/rich-text/`
(`RichTextEditor.tsx`, `RichTextViewer.tsx`, `EditorToolbar.tsx`, `index.ts`). Nothing in the
landing tree imports them, so extensions, content format, and change handlers do not apply.

## 5. Env vars, auth, redirects, analytics

| Item | Finding |
|---|---|
| Env vars read by the page | None. `NEXT_PUBLIC_API_URL` (`client.ts:6`) and `NEXT_PUBLIC_APP_VERSION` (`(app)/layout.tsx:33`) are read elsewhere |
| Auth or session on the page | None. It renders the same for signed-in and signed-out visitors, so signed-in users also see "Log In" |
| Route protection | `/` is on the exact-match public list at `proxy.ts:8` |
| Redirects away from `/` | None |
| Redirects and links **to** `/` | Logout (`useAppShellData.ts:72`), not-found link (`not-found/page.tsx:9`), logo link. **The `/` route must stay** |
| Link targets that must stay public | `/login` and `/register`, both on the `proxy.ts:8` list |
| Analytics or tracking | None anywhere in `client/src` |
| Metadata | `title` and `description` come from `layout.tsx:6`. The page sets none of its own |

## 6. DOM hooks

| Hook | Location | Used by anything? |
|---|---|---|
| `id="hero-headline"` | `page.tsx:13` | No references found in `client/src` |
| `id="features"` | `page.tsx:21` | No references found in `client/src`; could be an in-page anchor target |
| `data-theme` on `<html>` | `layout.tsx:19` | **Yes:** `ThemeScript`, `ThemeToggle`, and every theme rule in `globals.css` |
| `localStorage["theme"]` | `ThemeScript.tsx:16` | **Yes:** sets the theme before paint |
| `canvasRef` on `<canvas>` | `CubeLinesCanvas.tsx:283` | **Yes:** the animation depends on it |
| `Header` prop `variant` (`default`, `transparent`, `auth`) | `header.tsx:5` | **Yes:** the page uses `transparent`; login and register use `auth` |

The page has no form field names, input validation, or `data-testid`. There are no
`data-testid` attributes anywhere in `client/src`, and the client has no test files.

## 7. Server and client boundaries

| Component | Boundary | Keep as is |
|---|---|---|
| `page.tsx` | Server | Must not gain hooks or browser APIs without a new client child |
| `CubeLinesCanvas.tsx` | Client | Uses `useEffect`, `window`, and `document` |
| `header.tsx` | No directive | Rendered from server (`page.tsx`) and client (`LoginView`, `RegisterView`) trees, so it must work in both |
| `ThemeScript.tsx` | Client | Injected through `useServerInsertedHTML`; `layout.tsx` also needs `suppressHydrationWarning` |

## 8. Risks found for later steps

These do not change any endpoint, but they could break something during the redesign.
Section 10 records which ones the first review settled.

1. **Header changes reach other pages.** `LoginView.tsx:26` and `RegisterView.tsx:32` render
   the same `Header` with `variant="auth"`, and the `.logo` and `.transparent` styles apply there.
2. **A global `--border` token would change the not-found page.** `not-found.module.css:27`
   and `header.module.css:2` use `var(--border)`, which is undefined today. Defining it on
   `:root`, as the CLAUDE.md sample does, would make those borders appear. Scoping the palette
   to a landing wrapper avoids this.
3. **The theme mechanism is `[data-theme]`, not `prefers-color-scheme`.** The CLAUDE.md sample
   uses the media query; its note says to match the site, which means `[data-theme="dark"]`.
4. **The existing theme tokens differ from the new palette.** `globals.css` has, for example,
   `--color-bg: #F8F6F4` in light mode, against the palette's `#FAF7F2`. Editing those values
   would restyle the whole app.
5. **Visitors to `/` can't switch themes.** The default is dark, and `ThemeToggle` appears only
   in `AppShell`. Light mode shows only if `localStorage.theme` is already `light`.
6. **The canvas is white-only.** It draws with `rgba(255, 255, 255, ...)` throughout, so the
   lines would be nearly invisible on the light background. It also sizes itself from the
   window rather than its container.
7. **Hard-coded colors to replace:** `landing.module.css` (including a cyan hover border) and
   `header.module.css` (`.logo`, `.createAccountBtn`, `.loginLink`).

Two CSS files look unused: `src/app/page.module.css` and `src/app/login/login.module.css`
have no importers.

## 9. CLAUDE.md unknowns detected from the repo

CLAUDE.md was **not edited**. Proposed values for review:

| Placeholder | Detected value | Source |
|---|---|---|
| Page path | `client/src/app/page.tsx` and `client/src/app/landing/` | File tree |
| Styling | CSS Modules plus global CSS variables; MUI and Emotion are installed; no Tailwind | `package.json`, source |
| Package manager | Yarn 4.12.0 | `packageManager` field |
| Dev / Build / Lint | `yarn dev` / `yarn build` / `yarn lint` | `client/package.json` |
| Typecheck | **No script.** `yarn tsc --noEmit` would be the equivalent | `client/package.json` |
| Tests | **No test script or test files in the client** | `client/package.json`, file tree |
| Backend directory | `server/` | Repo root |
| API client | `client/src/lib/api/client-settings/client.ts` | `createClient` call |
| Generated schema | `client/src/lib/api/client-settings/schema.d.ts` (`yarn openapi:generate`) | `client/package.json` |
| `app/api/**` route handlers | None in the client | File tree |
| Service files | `client/src/lib/api/*.api.ts` | File tree |
| API-wrapping hooks | `client/src/lib/hooks/*` | File tree |
| `.env*` | None in `client/`; the pattern is gitignored | `.gitignore`, file tree |
| `middleware.ts` | Named `client/src/proxy.ts` in this Next.js version | File tree |
| Auth config | `proxy.ts` reads the `access_token` and `refresh_token` cookies; `client.ts` adds the CSRF header and retries after a token refresh | Source |
| Endpoints used by this page | **None.** The sample rows do not exist in the client | Search |
| Request contract, headers | Not applicable to this page | Section 1 |
| DOM hooks (`email`, `message`, `#signup-form`) | Samples only; see section 6 | Search |
| Redirect after success (`/thank-you`) | Sample only; no such route | Search |
| Analytics / page env vars | None | Section 5 |
| Dark-mode mechanism | `data-theme` on `<html>`, stored in `localStorage["theme"]`, default dark | Source |
| Fonts in use | Poppins (`--font-body`), Momo Signature (`--font-logo`), Roboto Mono (`--font-mono`) | `fonts.ts` |
| Backend scope | Nothing in the landing tree imports from `server/` | Imports |

CLAUDE.md now defines brand tone, fonts, and the hero background. Its reference links and
target design image are still placeholders.

## 10. Review decisions (round 1)

| # | Topic | Decision |
|---|---|---|
| 1 | Confirm the four existing rows in section 3 | **Not answered yet;** the rows stay "no" |
| 2 | Target paths | Confirmed: `client/src/app/landing/` and `client/src/app/page.tsx` |
| 3 | Restyle shared `Header` | Yes. Login and register will get a matching redesign later |
| 4 | Palette scope | New palette is the base for the whole app and rolls out to other pages after this redesign |
| 5 | Theme toggle on landing | Yes |
| 6 | Signed-in nav | Replace with a "My Account" button with profile icon and a "Log out" button |
| 7 | Verification | `yarn tsc --noEmit` is fine and no new tests are needed; browser testing is required after changes, including mobile |

Updates to CLAUDE.md settled risk 3 (`data-theme` is now specified) and risk 6 (the hero uses
`--bg` in each theme, and the canvas reads theme-aware line and marker colors).

## 11. Review decisions (round 2)

| Topic | Decision |
|---|---|
| "My Account" destination | `/dashboard` |
| Sign-in check | `page.tsx` reads the cookies with `cookies()`, using the presence check at `proxy.ts:16-18` |
| Logout | New client component calls the existing `logout()`, then `window.location.href = "/"`, matching `useAppShellData.ts:68-73` |
| Browser testing | No backend calls. A dummy cookie in the test browser shows the signed-in nav. The user clicks "Log out" once against their local backend and reports the result |
| Tokens | CLAUDE.md `:root` block goes in `globals.css`; existing `--color-*` values stay until each page migrates. Accepted side effects: the border at `not-found.module.css:27` appears, and `color-scheme` changes native scrollbars and controls on every page |
| Default theme | Stays dark for first-time visitors (`layout.tsx:19`, `ThemeScript.tsx:20`), although CLAUDE.md describes light as the default |

### Known limitation: sign-in check (accepted for now)

The landing page checks only whether an auth cookie exists; it does not validate it. A visitor
with an expired or invalid cookie sees "My Account" and "Log out" until a later API call clears
the cookie. `/` is also dynamically rendered as a result. Revisit this if the header needs to
be exact.

## 12. Review decisions (round 3)

| Topic | Decision |
|---|---|
| Four original rows in section 3 | Confirmed |
| Step outlines | Separate decorative SVG in the hero (`HeroSteps.tsx`); canvas geometry unchanged |
| Light-mode lines | Full `--hero-line` opacity in light mode; dark-mode opacities unchanged |
| Fonts | Global now: Poppins, DM Sans, IBM Plex Mono, Hammersmith One. This changes text on every page |
| Hero call to action | Yes, with signed-out and signed-in versions |
| Target design | Two images (dark and light) supplied by the user; they replace the simpler planned sections |

## 13. Open items after implementation

1. **Log out:** confirmed working by the user against the local backend.
2. **Signed-in app pages:** not opened, because they call the API. The global fonts, sidebar
   wordmark, and restyled theme toggle there are unchecked.
3. **Privacy and Terms:** shown in the target footer as plain text. No such routes exist, so they are not links.
4. **Where the target differs from CLAUDE.md** (built to the target image):
   - The hero is left-aligned, not centered.
   - The wordmark text uses `--text` and only its stair icon is lavender. CLAUDE.md asks for a
     lavender wordmark, which also conflicts with its no-lavender-text-on-light rule.
   - The nav bar shares the page background rather than `--surface`.
5. **Canvas removed at the user's request:** `CubeLinesCanvas.tsx` and its CSS are deleted, and
   the hero art is now the static SVG in `HeroSteps.tsx`. This supersedes the canvas rules in
   CLAUDE.md, the canvas rows in sections 3, 6, and 7, and the canvas check in its verification list.
6. **FAQ answers:** the target shows only the first. The other three were written from the code,
   including that educator accounts are created by an administrator (self-signup calls
   `AuthController_registerStudent`).
7. **320px width:** "Log out" wraps to its own row. No overflow.
8. **Reference links in CLAUDE.md** remain placeholders.
