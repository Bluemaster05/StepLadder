/** A dated name for a download, in plain characters: it goes in a header and onto any OS. */
export function exportFileName(name: string, extension: string): string {
  const plain = name.replace(/[^A-Za-z0-9_-]+/g, ' ').trim();
  const date = new Date().toISOString().slice(0, 10);
  return `${plain || 'StepLadder export'} ${date}${extension}`;
}
