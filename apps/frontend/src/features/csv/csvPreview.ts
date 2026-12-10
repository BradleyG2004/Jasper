/**
 * First lines of a CSV file, cut into cells, for the import preview.
 * shortcut: splits on `;` and drops quotes, so a quoted `;` or line break shows wrong; the
 * server parses properly, upgrade only if the preview misleads users.
 */
export function previewRows(text: string, max = 5): string[][] {
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .slice(0, max + 1) // + the header
    .map((line) => line.split(';').map((cell) => cell.replace(/^"|"$/g, '').trim()));
}
