"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  getCourseById,
  getCourseMembers,
  updateMember,
} from "@/lib/api/courses.api";
import { AddStudentsModal } from "@/app/components/AddStudentsModal";
import styles from "./students.module.css";

interface StudentMemberItem {
  id: number; // membership ID
  userId: number;
  name: string;
  email: string;
  role: "student" | "ta";
}

export default function TeacherCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>("Course Title");
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>("Sequence 465");
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "student" | "ta">("all");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // 3-Dot popover state
  const [activeMenuStudentId, setActiveMenuStudentId] = useState<number | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

  const loadCourseAndMembers = useCallback(async () => {
    try {
      // 1. Fetch Course details
      const courseRes = await getCourseById(courseId);
      if (courseRes.success && courseRes.data) {
        setCourseTitle(courseRes.data.title);
        const seq = courseRes.data.sequence_number
          ? `Sequence ${courseRes.data.sequence_number}`
          : courseRes.data.semester && courseRes.data.year
          ? `${courseRes.data.semester} ${courseRes.data.year}`
          : "Sequence 465";
        setSequenceSubtitle(seq);
      }

      // 2. Fetch Course Members
      const membersRes = await getCourseMembers(courseId);
      if (membersRes.success && membersRes.data) {
        const mappedMembers: StudentMemberItem[] = membersRes.data.map((m) => {
          const email = m.user?.email || "";
          const handle = email.split("@")[0] || "Student";
          const formattedName =
            handle.charAt(0).toUpperCase() + handle.slice(1);
          const roleType =
            m.role === "TEACHING_ASSISTANT" ? "ta" : "student";
          return {
            id: m.id,
            userId: m.user?.id ?? 0,
            name: formattedName,
            email,
            role: roleType,
          };
        });
        setStudents(mappedMembers);
      } else {
        setStudents([]);
      }
    } catch {
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourseAndMembers();
  }, [loadCourseAndMembers]);

  // Close 3-dot menu when clicking outside
  useEffect(() => {
    function handleWindowClick() {
      setActiveMenuStudentId(null);
      setMenuPosition(null);
    }
    window.addEventListener("click", handleWindowClick);
    return () => window.removeEventListener("click", handleWindowClick);
  }, []);

  // Handle role edit (Student <-> TA)
  async function handleToggleTaRole(student: StudentMemberItem) {
    const nextRole: "STUDENT" | "TEACHING_ASSISTANT" =
      student.role === "ta" ? "STUDENT" : "TEACHING_ASSISTANT";

    setActiveMenuStudentId(null);
    setMenuPosition(null);

    // Optimistic update
    setStudents((prev) =>
      prev.map((s) =>
        s.id === student.id
          ? { ...s, role: nextRole === "TEACHING_ASSISTANT" ? "ta" : "student" }
          : s
      )
    );

    try {
      const res = await updateMember(student.id, { role: nextRole });
      if (!res.success) {
        // Rollback on error
        setStudents((prev) =>
          prev.map((s) => (s.id === student.id ? student : s))
        );
      }
    } catch {
      // Rollback on failure
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? student : s))
      );
    }
  }

  // Filtered students list based on search and role filter
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (roleFilter !== "all" && s.role !== roleFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, roleFilter, searchQuery]);

  const studentCount = useMemo(
    () => students.filter((s) => s.role === "student").length,
    [students]
  );
  const taCount = useMemo(
    () => students.filter((s) => s.role === "ta").length,
    [students]
  );

  const activeStudent = useMemo(
    () => students.find((s) => s.id === activeMenuStudentId) || null,
    [students, activeMenuStudentId]
  );

  return (
    <div className={styles.container}>
      {/* Back Link to Course */}
      <Link
        href={`/teacher/courses/${courseId}`}
        className={styles.backLink}
        aria-label="Back to course dashboard"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        <span>Back to course</span>
      </Link>

      {/* Header with Title and Horizontal Accent Line */}
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{courseTitle} — Students</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.courseSubtitle}>{sequenceSubtitle}</p>
      </div>

      {/* Toolbar: Search and Add Students */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <div className={styles.searchContainer}>
            <div className={styles.searchIcon} aria-hidden="true">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search enrolled students..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.toolbarRight}>
          <button
            type="button"
            className={styles.addStudentsButton}
            onClick={() => setIsAddModalOpen(true)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Add students</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className={styles.filterTabs}>
        <button
          type="button"
          className={`${styles.tabButton} ${
            roleFilter === "all" ? styles.tabButtonActive : ""
          }`}
          onClick={() => setRoleFilter("all")}
        >
          All
          <span className={styles.tabCount}>({students.length})</span>
        </button>
        <button
          type="button"
          className={`${styles.tabButton} ${
            roleFilter === "student" ? styles.tabButtonActive : ""
          }`}
          onClick={() => setRoleFilter("student")}
        >
          Students
          <span className={styles.tabCount}>({studentCount})</span>
        </button>
        <button
          type="button"
          className={`${styles.tabButton} ${
            roleFilter === "ta" ? styles.tabButtonActive : ""
          }`}
          onClick={() => setRoleFilter("ta")}
        >
          TAs
          <span className={styles.tabCount}>({taCount})</span>
        </button>
      </div>

      {/* Students List Container */}
      {loading ? (
        <div className={styles.loadingMessage}>Loading students...</div>
      ) : filteredStudents.length === 0 ? (
        <div className={styles.noStudentsMessage}>
          {searchQuery
            ? "No students match your search."
            : roleFilter !== "all"
            ? `No members with ${roleFilter.toUpperCase()} role.`
            : "No students enrolled in this course yet. Click 'Add students' to enroll."}
        </div>
      ) : (
        <div className={styles.studentsList}>
          {filteredStudents.map((student) => (
            <div key={student.id} className={styles.studentCard}>
              <div className={styles.studentCardLeft}>
                <div className={styles.studentInfo}>
                  <span className={styles.studentName}>{student.name}</span>
                  <span className={styles.studentEmail}>{student.email}</span>
                </div>
              </div>

              <div className={styles.studentCardRight}>
                <div className={styles.studentRoleRow}>
                  <span
                    className={`${styles.roleDot} ${
                      student.role === "ta"
                        ? styles.roleDotTa
                        : styles.roleDotStudent
                    }`}
                    aria-hidden="true"
                  />
                  <span>[{student.role}]</span>
                </div>

                {/* 3-Dot Options Button */}
                <button
                  type="button"
                  className={styles.menuButton}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (activeMenuStudentId === student.id) {
                      setActiveMenuStudentId(null);
                      setMenuPosition(null);
                    } else {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const leftPos = Math.min(
                        rect.right - 220,
                        window.innerWidth - 240
                      );
                      setActiveMenuStudentId(student.id);
                      setMenuPosition({
                        top: rect.bottom + 6,
                        left: Math.max(leftPos, 16),
                      });
                    }
                  }}
                  aria-label={`Options for ${student.name}`}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <circle cx="12" cy="5" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="12" cy="19" r="2" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3-Dot Popover Menu */}
      {activeStudent && menuPosition && (
        <div
          className={styles.menuDropdown}
          style={{
            top: `${menuPosition.top}px`,
            left: `${menuPosition.left}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.menuHeader}>
            <div className={styles.menuHeaderLabel}>Student Info</div>
            <div className={styles.menuHeaderEmail}>{activeStudent.email}</div>
            <div className={styles.menuHeaderRole}>
              <span
                className={`${styles.roleDot} ${
                  activeStudent.role === "ta"
                    ? styles.roleDotTa
                    : styles.roleDotStudent
                }`}
                aria-hidden="true"
              />
              <span>
                {activeStudent.role === "ta"
                  ? "Teaching Assistant"
                  : "Student"}
              </span>
            </div>
          </div>

          <button
            type="button"
            className={styles.menuItem}
            onClick={() => handleToggleTaRole(activeStudent)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={styles.menuItemIcon}
            >
              <polyline points="16 3 21 3 21 8" />
              <line x1="4" y1="20" x2="21" y2="3" />
              <polyline points="21 16 21 21 16 21" />
              <line x1="15" y1="15" x2="21" y2="21" />
              <line x1="4" y1="4" x2="9" y2="9" />
            </svg>
            <span>
              {activeStudent.role === "ta" ? "Make student" : "Give TA role"}
            </span>
          </button>
        </div>
      )}

      {/* Add Students Modal */}
      <AddStudentsModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        courseId={courseId}
        enrolledUserIds={students.map((s) => s.userId)}
        onStudentsUpdated={loadCourseAndMembers}
      />
    </div>
  );
}
