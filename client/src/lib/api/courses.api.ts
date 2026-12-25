import { client } from './client-settings/client';
import { getApiErrorMessage } from './errorMessage';
import type { components } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { appShellPart, getAppShell } from './app-shell.api';
import { sharedRequest } from './sharedRequest';
import { apiFailure } from './apiFailure';

type CourseResponseDto = components['schemas']['CourseResponseDto'];
type CreateCourseDto = components['schemas']['CreateCourseDto'];
type UpdateCourseDto = components['schemas']['UpdateCourseDto'];
type MembershipResponseDto = components['schemas']['MembershipResponseDto'];
type CreateCourseMemberDto = components['schemas']['CreateCourseMemberDto'];
type UpdateCourseMemberDto = components['schemas']['UpdateCourseMemberDto'];
type CourseInviteResponseDto = components['schemas']['CourseInviteResponseDto'];
type CourseInviteResultDto = components['schemas']['CourseInviteResultDto'];
type CourseMemberCountsDto = components['schemas']['CourseMemberCountsDto'];
type StudentCandidatesDto = components['schemas']['StudentCandidatesDto'];

type CourseListResponse = CourseResponseDto[];
type MembershipListResponse = MembershipResponseDto[];

export type {
  CourseResponseDto,
  CreateCourseDto,
  UpdateCourseDto,
  MembershipResponseDto,
  CreateCourseMemberDto,
  UpdateCourseMemberDto,
  CourseInviteResponseDto,
  CourseInviteResultDto,
  StudentCandidatesDto,
  CourseListResponse,
  MembershipListResponse,
};

export async function createCourse(data: CreateCourseDto): Promise<ApiResponse<CourseResponseDto>> {
  const { data: res, error } = await client.POST('/api/courses', {
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to create course'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

/** How many archived courses the user has, for showing a link to them. */
export function getArchivedCourseCount(): Promise<ApiResponse<number>> {
  return appShellPart((shell) => shell.archivedCourseCount);
}

/** The first students matching `search` (2+ characters) who aren't in the course yet. */
export async function searchStudentCandidates(
  courseId: number,
  search: string
): Promise<ApiResponse<StudentCandidatesDto>> {
  const { data, error } = await client.GET('/api/courses/{id}/student-candidates', {
    params: { path: { id: courseId }, query: { search } },
  });
  if (error || !data) return apiFailure(error, 'Failed to search students');
  return { success: true, data, error: null };
}

/**
 * The user's courses, most recently opened first. Archived courses are left out unless
 * `archived` is true, which lists only those. The current ones come with the app shell's data.
 */
export async function getCourses(options: { archived?: boolean } = {}): Promise<ApiResponse<CourseListResponse>> {
  if (!options.archived) return appShellPart((shell) => shell.courses);
  const { data, error } = await client.GET('/api/courses', { params: { query: { archived: true } } });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch courses'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export async function getCourseMembers(courseId: number): Promise<ApiResponse<MembershipListResponse>> {
  const { data, error } = await client.GET('/api/courses/{id}/member', {
    params: { path: { id: courseId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch course members'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

/** How many students and TAs a course has, without loading them. */
export async function getCourseMemberCounts(courseId: number): Promise<ApiResponse<CourseMemberCountsDto>> {
  const { data, error } = await client.GET('/api/courses/{id}/member/count', {
    params: { path: { id: courseId } },
  });
  if (error || !data) return apiFailure(error, 'Failed to count course members');
  return { success: true, data, error: null };
}

export async function addMemberToCourse(courseId: number, data: CreateCourseMemberDto): Promise<ApiResponse<MembershipResponseDto>> {
  const { data: res, error } = await client.POST('/api/courses/{id}/member', {
    params: { path: { id: courseId } },
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to add member to course'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

export async function getCourseInvites(courseId: number): Promise<ApiResponse<CourseInviteResponseDto[]>> {
  const { data, error } = await client.GET('/api/courses/{id}/invites', {
    params: { path: { id: courseId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch course invites'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

/** Invites emails that have no account yet; the result says what happened to each one. */
export async function inviteStudentsByEmail(courseId: number, emails: string[]): Promise<ApiResponse<CourseInviteResultDto[]>> {
  const { data, error } = await client.POST('/api/courses/{id}/invites', {
    params: { path: { id: courseId } },
    body: { emails },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to invite students'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export async function cancelCourseInvite(inviteId: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/courses/invites/{inviteId}', {
    params: { path: { inviteId } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to cancel invite'),
        code: error.statusCode.toString(),
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

export async function updateMember(membershipId: number, data: UpdateCourseMemberDto): Promise<ApiResponse<MembershipResponseDto>> {
  const { data: res, error } = await client.PATCH('/api/courses/member/{memberId}', {
    params: { path: { memberId: membershipId } },
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to update member'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

export async function removeMemberFromCourse(membershipId: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/courses/member/{memberId}', {
    params: { path: { memberId: membershipId } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to remove member from course'),
        code: (error as { statusCode?: number })?.statusCode?.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}

export async function getMember(membershipId: number): Promise<ApiResponse<MembershipResponseDto | null>> {
  const { data, error } = await client.GET('/api/courses/member/{membershipId}', {
    params: { path: { membershipId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch member'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export const getCourseById = sharedRequest(async (id: number): Promise<ApiResponse<CourseResponseDto | null>> => {
  const { data, error } = await client.GET('/api/courses/{id}', {
    params: { path: { id } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to fetch course'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
});

/** Notes that the user opened the course, which puts it first in their course lists. */
export async function recordCourseVisit(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.POST('/api/courses/{id}/visit', { params: { path: { id } } });
  if (error) return apiFailure(error, 'Failed to record the visit');
  // The course list is in a new order
  getAppShell.clear();
  return { success: true, data: undefined, error: null };
}

export async function updateCourse(id: number, data: UpdateCourseDto): Promise<ApiResponse<CourseResponseDto>> {
  const { data: res, error } = await client.PATCH('/api/courses/{id}', {
    params: { path: { id } },
    body: data,
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to update course'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

/** Archives the course (hides it from course lists), or brings it back when `archived` is false. */
export async function setCourseArchived(id: number, archived: boolean): Promise<ApiResponse<CourseResponseDto>> {
  const path = archived ? '/api/courses/{id}/archive' : '/api/courses/{id}/unarchive';
  const { data: res, error } = await client.POST(path, {
    params: { path: { id } },
  });
  if (error || !res) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, `Failed to ${archived ? 'archive' : 'unarchive'} course`),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return {
    success: true,
    data: res,
    error: null,
  };
}

export async function deleteCourse(id: number): Promise<ApiResponse<void>> {
  const { error } = await client.DELETE('/api/courses/{id}', {
    params: { path: { id } },
  });
  if (error) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to delete course'),
        code: error.statusCode.toString(),
      },
    };
  }
  return {
    success: true,
    data: void 0,
    error: null,
  };
}
