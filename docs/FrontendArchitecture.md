# Frontend Architecture: Container / Presenter Pattern

This document outlines the architectural standard for all frontend pages and views in LabSite.

---

## 1. Core Principle: Separation of Data Retrieval from Rendering

To maintain high performance, avoid over-fetching, and ensure maintainable code, all views must separate **data fetching & state orchestration** from **visual presentation**.

```
┌────────────────────────────────────────────────────────┐
│  Page / Container Layer (`page.tsx`)                   │
│  - Reads route params (`useParams`)                    │
│  - Executes targeted data fetching (`loadXData`)       │
│  - Manages modal / lifecycle / mutation state          │
│  - ZERO UI markup outside of layout wrapper/modals     │
└──────────────────────────┬─────────────────────────────┘
                           │ Passes pure props & callbacks
                           ▼
┌────────────────────────────────────────────────────────┐
│  Presentational Component Layer (`components/<feature>`)│
│  - Pure UI rendering based on props                    │
│  - ZERO direct API calls or data fetching effects      │
│  - Semantic HTML, CSS modules (`DESIGNSPEC.md`)        │
│  - Role-specific views when layouts diverge            │
└────────────────────────────────────────────────────────┘
```

---

## 2. Containers (Page Level: `app/.../page.tsx`)

Each route `page.tsx` acts as a **Container**:

1. **Targeted Data Loaders**:
   - Each page defines its own dedicated loader (e.g., `loadStudentCourseData`, `loadTeacherCourseData`, `loadTaCourseData`).
   - **Never write monolithic, "catch-all" data fetching functions** that attempt to handle multiple roles simultaneously with complex `if/else` checks.

2. **No Over-Fetching**:
   - Fetch **only** what that specific role and page view actually needs.
   - *Example*: Teachers and TAs never need student step progress (`getStepProgress`); students never need teacher course member rosters (`getCourseMembers`) or ungraded submissions queues (`getSubmissions`).

3. **State & Action Orchestration**:
   - Manages loading states (`loading = true/false`), modals, and mutations (e.g., toggling published status).
   - Passes data and event callbacks as props into the presentational components.

---

## 3. Presenters (Component Views: `components/<feature>/`)

Presentational components live inside `src/app/components/<feature>/` and strictly follow these rules:

1. **Props-Driven**:
   - Accept typed data props (e.g., `assignments`, `stats`, `courseTitle`, `loading`) and action callbacks (e.g., `onTogglePublish`, `onOpenCreate`, `onOpenEdit`).
   - Never import or call API clients (`@/lib/api/*`) directly within presentational views.

2. **Role-Specific Views Over Megacomponents**:
   - When different roles (Student, Teacher, TA) have distinct layouts, permissions, or information density, create dedicated presentational components (e.g., `TeacherCourseView`, `StudentCourseView`, `TaCourseView`).
   - Do not bundle divergent role views into a single monster component with nested role branches.

3. **Standard Folder Structure**:
   ```
   src/app/components/<feature>/
   ├── types.ts                   # Prop types, data models, formatting helpers
   ├── Teacher<Feature>View.tsx   # Presentational view for teachers
   ├── Student<Feature>View.tsx   # Presentational view for students
   ├── Ta<Feature>View.tsx        # Presentational view for TAs
   └── index.ts                   # Barrel export
   ```

---

## 4. Reference Example: Course Views

See the Course Views implementation for the standard implementation:

- **Component Module**: [`client/src/app/components/course/`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/)
  - [`types.ts`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/types.ts): Data types (`TeacherAssignmentItem`, `StudentAssignmentItem`, `TaAssignmentItem`, `TeacherCourseStats`) and formatting helpers (`formatDueDate`, `formatSequenceSubtitle`).
  - [`TeacherCourseView.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/TeacherCourseView.tsx): Renders teacher stats (students count, needs grading count), create assignment card, publish toggles, and edit actions.
  - [`StudentCourseView.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/StudentCourseView.tsx): Renders assignments with student progress bar and status labels.
  - [`TaCourseView.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/components/course/TaCourseView.tsx): Renders course header, needs-grading count, and assignment submission inspection links.
- **Page Containers**:
  - [`teacher/courses/[courseId]/page.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/(app)/teacher/courses/[courseId]/page.tsx): Loads course, members, and ungraded count; does not call `getStepProgress`.
  - [`student/courses/[courseId]/page.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/(app)/student/courses/[courseId]/page.tsx): Loads assignments and student step progress; does not call `getCourseMembers` or `getSubmissions`.
  - [`ta/courses/[courseId]/page.tsx`](file:///c:/Users/logan/Documents/GitHub/Senior-Project/client/src/app/(app)/ta/courses/[courseId]/page.tsx): Loads course, needs-grading count, and assignments; does not call `getStepProgress`.
