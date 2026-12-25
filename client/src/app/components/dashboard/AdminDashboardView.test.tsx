import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminDashboardView, EMPTY_ADMIN_DASHBOARD, type AdminDashboardData } from "./AdminDashboardView";

function renderTotals(courseTotals: AdminDashboardData["courseTotals"]) {
  render(
    <AdminDashboardView
      {...EMPTY_ADMIN_DASHBOARD}
      courseTotals={courseTotals}
      userName="Pat"
      today={null}
      loading={false}
      loadError={null}
      onRetry={vi.fn()}
    />
  );
  return within(screen.getByRole("region", { name: "Course totals" }));
}

describe("AdminDashboardView course totals", () => {
  afterEach(cleanup);

  it("shows each total with its split", () => {
    const totals = renderTotals({
      activeCourses: 12,
      archivedCourses: 3,
      visibleAssignments: 31,
      hiddenAssignments: 1,
      studentEnrollments: 200,
      teachingAssistantEnrollments: 10,
    });
    expect(totals.getByText("15")).toBeTruthy();
    expect(totals.getByText("12 active · 3 archived")).toBeTruthy();
    expect(totals.getByText("32")).toBeTruthy();
    expect(totals.getByText("31 published · 1 draft")).toBeTruthy();
    expect(totals.getByText("210")).toBeTruthy();
    expect(totals.getByText("200 students · 10 TAs")).toBeTruthy();
  });

  it("shows zeros as zeros, not as missing", () => {
    const totals = renderTotals({
      activeCourses: 0,
      archivedCourses: 0,
      visibleAssignments: 0,
      hiddenAssignments: 0,
      studentEnrollments: 0,
      teachingAssistantEnrollments: 0,
    });
    expect(totals.getAllByText("0")).toHaveLength(3);
  });

  it("shows dashes when the totals could not be loaded", () => {
    expect(renderTotals(null).getAllByText("—")).toHaveLength(3);
  });
});
