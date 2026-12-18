const CJK_PATTERN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const LATIN_WORD_PATTERN = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

export function slugify(value: string): string {
  return String(value)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\u3400-\u4dbf\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function stripMarkdown(value: string): string {
  return String(value)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~|-]/g, ' ');
}

export function calculateReadingTime(content: string): number {
  const plainText = stripMarkdown(content);
  const cjkCharacters = plainText.match(CJK_PATTERN)?.length ?? 0;
  const latinWords = plainText.match(LATIN_WORD_PATTERN)?.length ?? 0;
  const minutes = cjkCharacters / 300 + latinWords / 200;

  return Math.max(1, Math.ceil(minutes));
}

export function formatDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

export function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getYear(date: Date): number {
  return date.getUTCFullYear();
}
