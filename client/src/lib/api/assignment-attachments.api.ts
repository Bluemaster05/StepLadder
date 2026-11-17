import { apiUrl, client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { getApiErrorMessage } from './errorMessage';

type AssignmentAttachmentResponseDto = components['schemas']['AssignmentAttachmentResponseDto'];
type AttachmentUploadBody = NonNullable<
  operations['AssignmentAttachmentsController_add']['requestBody']
>['content']['multipart/form-data'];

export type { AssignmentAttachmentResponseDto };

/** File extensions the server accepts, for the file picker. Kept in step with the server. */
export const ATTACHMENT_ACCEPT =
  '.png,.jpg,.jpeg,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.md,.csv,.zip';

/** URL that opens an attachment (images and PDFs in place) or, with `download`, saves it. */
export function attachmentFileUrl(
  assignmentId: number,
  attachmentId: number,
  download = false
): string {
  const query = download ? '?download=true' : '';
  return apiUrl(`/api/assignments/${assignmentId}/attachments/${attachmentId}/file${query}`);
}

export async function getAssignmentAttachments(
  assignmentId: number
): Promise<ApiResponse<AssignmentAttachmentResponseDto[]>> {
  const { data, error } = await client.GET('/api/assignments/{id}/attachments', {
    params: { path: { id: assignmentId } },
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Failed to load attachments'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Uploads a file to the assignment, or to one of its steps when `stepId` is given. */
export async function uploadAssignmentAttachment(
  assignmentId: number,
  file: File,
  stepId: number | null = null
): Promise<ApiResponse<AssignmentAttachmentResponseDto>> {
  const formData = new FormData();
  formData.append('file', file);

  const { data, error } = await client.POST('/api/assignments/{id}/attachments', {
    params: { path: { id: assignmentId }, query: stepId === null ? {} : { stepId } },
    // openapi-fetch sends FormData as is; the schema types the binary field as a string
    body: formData as unknown as AttachmentUploadBody,
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, `Could not upload ${file.name}`),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

/** Attaches a web link to the assignment, or to one of its steps when `stepId` is given. */
export async function addAssignmentLink(
  assignmentId: number,
  link: { url: string; title?: string },
  stepId: number | null = null
): Promise<ApiResponse<AssignmentAttachmentResponseDto>> {
  const { data, error } = await client.POST('/api/assignments/{id}/attachments/links', {
    params: { path: { id: assignmentId }, query: stepId === null ? {} : { stepId } },
    body: link,
  });
  if (error || !data) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Could not add the link'),
        code: error?.statusCode.toString() ?? '0',
      },
    };
  }
  return { success: true, data, error: null };
}

export async function deleteAssignmentAttachment(
  assignmentId: number,
  attachmentId: number
): Promise<ApiResponse<null>> {
  const { error, response } = await client.DELETE(
    '/api/assignments/{id}/attachments/{attachmentId}',
    { params: { path: { id: assignmentId, attachmentId } } }
  );
  if (error || !response.ok) {
    return {
      success: false,
      data: null,
      error: {
        message: getApiErrorMessage(error, 'Could not remove the attachment'),
        code: error?.statusCode.toString() ?? String(response.status),
      },
    };
  }
  return { success: true, data: null, error: null };
}
