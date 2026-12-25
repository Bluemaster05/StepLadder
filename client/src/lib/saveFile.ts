/** Has the browser save a file that was already fetched. */
export function saveFile(file: Blob, fileName: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Not right away: some browsers read it after the click returns
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
