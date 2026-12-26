import { apiUrl, client } from './client-settings/client';
import type { components, operations } from './client-settings/schema';
import type { ApiResponse } from './types/ApiResponse.type';
import { apiFailure } from './apiFailure';
import { prefetchable } from './sharedRequest';

type TransferOptionsDto = components['schemas']['TransferOptionsDto'];
type TransferExportSummaryDto = components['schemas']['TransferExportSummaryDto'];
type TransferImportResultDto = components['schemas']['TransferImportResultDto'];
type ImportBody = NonNullable<
  operations['TransferController_import']['requestBody']
>['content']['multipart/form-data'];

export type { TransferOptionsDto, TransferExportSummaryDto, TransferImportResultDto };

export interface TransferSelection {
  courseIds: number[];
  labIds: number[];
  configIds: number[];
}

function toQuery(selection: TransferSelection): Record<keyof TransferSelection, string> {
  return {
    courseIds: selection.courseIds.join(','),
    labIds: selection.labIds.join(','),
    configIds: selection.configIds.join(','),
  };
}

/** The teacher's courses, labs and grader configs they can export. */
export const getTransferOptions = prefetchable(async (): Promise<ApiResponse<TransferOptionsDto>> => {
  const { data, error } = await client.GET('/api/transfer/options');
  if (error || !data) return apiFailure(error, 'Could not load exportable items');
  return { success: true, data, error: null };
});

/** An export's size and anything it would leave out, checked before downloading it. */
export async function getExportSummary(
  selection: TransferSelection
): Promise<ApiResponse<TransferExportSummaryDto>> {
  const { data, error } = await client.GET('/api/transfer/export/summary', {
    params: { query: toQuery(selection) },
  });
  if (error || !data) return apiFailure(error, 'Could not prepare export');
  return { success: true, data, error: null };
}

/** Where the browser downloads the export from. It can be large, so it isn't fetched here. */
export function exportUrl(selection: TransferSelection): string {
  return apiUrl(`/api/transfer/export?${new URLSearchParams(toQuery(selection)).toString()}`);
}

/** Creates everything in an export file in the current teacher's account. */
export async function importTransferFile(file: File): Promise<ApiResponse<TransferImportResultDto>> {
  const formData = new FormData();
  formData.append('file', file);
  const { data, error } = await client.POST('/api/transfer/import', {
    // openapi-fetch sends FormData as is; the schema types the binary field as a string
    body: formData as unknown as ImportBody,
  });
  if (error || !data) return apiFailure(error, `Could not import ${file.name}`);
  return { success: true, data, error: null };
}
