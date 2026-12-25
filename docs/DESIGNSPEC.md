# StepLadder — Design System Reference
These are hard rules, not suggestions — the agent should not invent colors, fonts, or spacing values that aren't listed here. If a needed value isn't defined below, the agent should ask rather than guess (see "Open questions" at the end).

---

## 1. Stack assumptions

- Next.js App Router
- Fonts loaded via `next/font/google`, exposed as CSS variables from the root layout
- All color/spacing/font values live as CSS custom properties in `app/globals.css` — **never hardcode a hex value or px value inside a component's className/style**
- **Dark mode is the default theme.** Light mode is a toggle in the sidebar footer (Section 9)
- Fully responsive: sidebar becomes a hamburger drawer, and the header breadcrumb disappears, below the mobile breakpoint (Section 10)

---

## 2. Color tokens

```css
:root,
[data-theme='light'] {
  --color-bg: #F8F6F4;
  --color-text: #272C31;
  --color-subtext: #656A70;
  --color-accent: #8AE6D2;
  --color-surface: #ECE9E5;        /* card / container background */
  --color-sidebar-bg: #ECE9E5;
  --color-sidebar-hover: #D9E4E2;
  --color-header-line: #BEBAB5;
  --color-hover-border: #656A70;
  --color-text-on-accent: #181D22;
  --color-progress-track: #181D22;

  --color-status-complete: #8AE6D2;
  --color-status-incomplete: #F3D6AB;
  --color-status-overdue: #EDCBE2;
  --color-status-not-started: #E48A64;

  --color-role-student: #8AE6D2;
  --color-role-ta: #F3D6AB;
  --color-role-teacher: #E48A64;
}

[data-theme='dark'] {
  --color-bg: #181D22;
  --color-text: #F8F4F4;
  --color-subtext: #A2A2A2;
  --color-accent: #AB89F1;
  --color-surface: #272C31;        /* card / container background */
  --color-sidebar-bg: #272C31;     /* same as page bg */
  --color-sidebar-hover: #21262A;
  --color-header-line: #F8F4F4;
  --color-hover-border: #F8F4F4;
  --color-text-on-accent: #181D22;
  --color-progress-track: #181D22;

  --color-status-complete: #AB89F1;
  --color-status-overdue: #E1779A;
  --color-status-incomplete: #E48A64;
  --color-status-not-started: #8AE6D2;

  --color-role-student: #AB89F1;
  --color-role-ta: #E48A64;
  --color-role-teacher: #8AE6D2;
}
```

**Rule:** if a new token is ever needed, add it to *both* blocks at the same time, then reference it with `var(--color-*)`. No component should define its own color.

**Role vs. status vs. accent — don't merge these, even where hex values coincide:**
- **Role** tokens (`--color-role-*`) color the small dot next to a course's `{role}` label on course cards, and only that. A student sees a different dot color than a TA or teacher — this replaces the earlier "plain accent dot" version.
- **Status** tokens (`--color-status-*`) color things like the grading-status dot on a submission — complete/incomplete/overdue/not-started.
- **Accent** (`--color-accent`) is the general UI accent: active sidebar item, progress bar fill, focus rings.

Several of these share the same hex value on purpose (e.g. student = accent in both themes) — keep them as separate named tokens anyway, so changing one later doesn't silently change the others.

---

## 3. Typography

Both fonts come from `next/font/google`.

```ts
// app/fonts.ts
import { Poppins, Momo_Signature } from 'next/font/google'

export const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  fallback: ['Roboto', 'sans-serif'],
})

export const momoSignature = Momo_Signature({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--font-logo',
  fallback: ['Roboto', 'sans-serif'],
})
```

```css
body { font-family: var(--font-body), Roboto, sans-serif; }
.logo { font-family: var(--font-logo), Roboto, sans-serif; }
```

- **Logo / wordmark only:** `var(--font-logo)`
- **Everything else** (nav, breadcrumb, headings, body, buttons, labels): `var(--font-body)`

---

## 4. Page shell

**Every page uses the same shell — header + sidebar — including the dashboard.** New pages never rebuild this markup; they render inside a shared layout.

```
app/
  layout.tsx              → fonts, ThemeProvider, globals.css
  (app)/
    layout.tsx            → <Header /> + <Sidebar /> + {children}
    dashboard/page.tsx
    courses/page.tsx
    courses/[id]/page.tsx
    ...any new page goes here, automatically gets the shell
```

If a route genuinely shouldn't have the shell (e.g. login/landing), put it in its own route group with a minimal `layout.tsx`. Default assumption: every authenticated page, dashboard included, gets the shell.

### Layout diagram (desktop)

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER — StepLadder logo · breadcrumb          60px tall          │
├───────────┬────────────────────────────────────────┬──────────┤
│           │← 50px gap →  MAIN CONTENT               │          │
│  SIDEBAR  │               Page Title                │  ← 125px │
│  nav      │               ───────────────────       │  min, or │
│  items    │                                          │  ~15vw   │
│           │               [content...]               │  on      │
│  ────────  │                                          │  ultra-  │
│  toggle   │                                          │  wide    │
│  user +   │                                          │          │
│  logout   │                                          │          │
└───────────┴────────────────────────────────────────┴──────────┘
```

### Measurements

| Element | Rule |
|---|---|
| Header | Full viewport width, **60px** tall. |
| Sidebar | Flush left, full height below header (`top: 60px; height: calc(100vh - 60px)`). Width `clamp(200px, 12.5vw, 280px)`. |
| Gap: sidebar → main content | **50px** (main content's left margin; sidebar itself stays flush left). |
| Main content right margin | **125px** baseline, growing so ~15% of viewport stays empty on ultra-wide: `margin-right: max(125px, 15vw)`. Left-aligned, no centering. |
| Container padding | 10px, all containers. |
| Page title underline | Touches the title, no gap. Spans the main-content column width, not the viewport. Color: `var(--color-header-line)`. |
| Header bottom divider | Full viewport width, same color token. |

---

## 5. Header breadcrumb navigation

The header shows a page-map trail (e.g. `Dashboard > Course Name > Assignment Name`) next to the logo.

- **Always rooted at "Dashboard."** Each page supplies its own trail.
- **Hover:** the segment underlines (no color change needed — keep `var(--color-subtext)`).
- **Click:** navigates to that level's route.
- **Current (last) segment:** plain text, not a link — you're already there, so it doesn't need hover/click behavior.
- **Separator:** `>` in `var(--color-subtext)`.
- **Mobile:** hidden entirely below the breakpoint (Section 10).

```tsx
type BreadcrumbItem = { label: string; href: string }

function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="breadcrumb" className="breadcrumb">
      {items.map((item, i) => {
        const isLast = i === items.length - 1
        return (
          <span key={item.href}>
            {isLast
              ? <span className="breadcrumb-current">{item.label}</span>
              : <Link href={item.href} className="breadcrumb-link">{item.label}</Link>}
            {!isLast && <span className="breadcrumb-separator"> &gt; </span>}
          </span>
        )
      })}
    </nav>
  )
}
```

```css
.breadcrumb-link, .breadcrumb-current, .breadcrumb-separator {
  color: var(--color-subtext);
}
.breadcrumb-link { text-decoration: none; }
.breadcrumb-link:hover { text-decoration: underline; }

@media (max-width: 768px) {
  .breadcrumb { display: none; }
}
```

Each page passes its own `items`, e.g. a course page: `[{label:'Dashboard',href:'/dashboard'}, {label:courseTitle,href:'/courses/'+id}]`.

---

## 6. Containers / cards

- **Background:** `var(--color-surface)` — distinct from the page background.
- **Border radius: 0** everywhere, no exceptions (toggle switches are an exception as a control, not a content container).
- **Default state:** no border (or 1px transparent, so nothing shifts on hover).
- **Hover (interactive containers only** — course cards, assignment cards): `1px solid var(--color-hover-border)`.
- Non-interactive wrappers (e.g. the outer "Continue working" panel) don't need a hover state.
- **Progress bar:** track `var(--color-progress-track)`, fill `var(--color-accent)`.
- **Course card role dot:** uses `var(--color-role-*)` matching that course's role, not the accent.

---

## 7. Sidebar nav states

- **Default:** `var(--color-sidebar-bg)`, text `var(--color-text)`.
- **Hover:** background → `var(--color-sidebar-hover)`.
- **Active / current page:** background → `var(--color-accent)`, text → `var(--color-text-on-accent)` for contrast.

---

## 8. Focus states (keyboard navigation)

```css
:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}
```
Applies to every interactive element — nav items, breadcrumb links, buttons, form controls.

---

## 9. Sidebar footer

Bottom of the sidebar, stacked top → bottom:

1. **Theme toggle** (sun / switch / moon)
2. **User info row:** avatar (circle) + name (`var(--color-text)`, bold) + role (`var(--color-subtext)`, smaller, stacked under the name) on the left; **log-out icon button** right-aligned in the same row.

> Log Out no longer lives in the header — it only lives here now.

```tsx
<div className="sidebar-footer">
  <ThemeToggle />
  <div className="sidebar-user">
    <div className="sidebar-user-info">
      <Avatar user={user} />
      <div>
        <p className="sidebar-user-name">{user.name}</p>
        <p className="sidebar-user-role">{user.role}</p>
      </div>
    </div>
    <button aria-label="Log out" onClick={handleLogout} className="sidebar-logout">
      <LogOutIcon size={18} />
    </button>
  </div>
</div>
```

**Theme toggle implementation** (works with or without daisyUI; drives the actual `data-theme` attribute directly):

```tsx
'use client'
import { useEffect, useState } from 'react'

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(true) // dark is default

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
    localStorage.setItem('theme', isDark ? 'dark' : 'light')
  }, [isDark])

  return (
    <label className="flex cursor-pointer gap-2">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="5" />
        <path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
      </svg>
      <input type="checkbox" checked={!isDark} onChange={(e) => setIsDark(!e.target.checked)} className="toggle" />
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    </label>
  )
}
```

Read `localStorage.getItem('theme')` on initial load (ideally an inline script in `layout.tsx`, before paint) to avoid a flash of the wrong theme — falling back to `'dark'` when nothing is stored yet.

---

## 10. Responsive / mobile

- **Breakpoint:** below 768px (adjust if needed).
- **Sidebar:** hidden by default, becomes an off-canvas drawer behind a hamburger icon in the header. Opens with a scrim; closes on scrim tap or nav selection. Footer (toggle + user info + logout) moves with it into the drawer.
- **Header breadcrumb:** hidden entirely (Section 5).
- **Header:** stays full width, 60px tall; hamburger replaces the fixed sidebar trigger.
- **Main content margins:** desktop's 50px/125px gutters collapse to a consistent 16–24px on mobile.
- **Cards:** stack full-width, single column.

---

## 11. Agent checklist before finishing a page

- [ ] No hardcoded hex or px color values — everything pulls from `var(--color-*)`
- [ ] Page renders inside the shared shell layout, not custom header/sidebar markup
- [ ] Body text uses `var(--font-body)`; logo is the only thing using `var(--font-logo)`
- [ ] Containers use `var(--color-surface)`, `border-radius: 0`, border only on hover
- [ ] Course card role dot uses `var(--color-role-*)`; submission status uses `var(--color-status-*)` — not interchanged, not plain accent
- [ ] Active sidebar item swaps to `var(--color-accent)` background + `var(--color-text-on-accent)` text
- [ ] `:focus-visible` present on every interactive element
- [ ] Header breadcrumb underlines on hover, last segment is non-interactive, hidden on mobile
- [ ] Log Out lives only in the sidebar footer, not the header
- [ ] Sidebar footer order is toggle → user info + logout, in that order
- [ ] Layout collapses correctly below 768px
- [ ] Both light and dark theme values added for any new token
- [ ] Anything that loads data shows skeletons in its own layout while it waits (section 9 of [FrontendArchitecture.md](FrontendArchitecture.md))

---

## 12. Open questions

1. **"50px" interpretation** — applied as the main content's left margin, sidebar staying flush left. Flag if you meant a floating/inset sidebar instead.
2. **Mobile breakpoint value** — 768px is a placeholder.
3. **Breadcrumb separator** — used `>` as a reasonable default; say if you want something else (`/`, a chevron icon, etc.).
4. **Avatar styling** — not specified whether it's a real photo, initials, or a flat placeholder circle, or what background color to use for the placeholder state.