import { ValidationError } from './validation';

export const MAX_BOOK_PDF_BYTES = 25 * 1024 * 1024;

export interface PreparedBookPdf {
  bytes: Uint8Array;
}

export interface BookPdfLocation {
  repositoryPath: string;
  referencePath: string;
}

function asciiAt(bytes: Uint8Array, start: number, end: number): string {
  const safeEnd = Math.min(end, bytes.length);
  let output = '';

  for (let index = start; index < safeEnd; index += 1) {
    output += String.fromCharCode(bytes[index] ?? 0);
  }

  return output;
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8 || asciiAt(bytes, 0, 5) !== '%PDF-') {
    return false;
  }

  const tailStart = Math.max(5, bytes.length - 4096);

  for (let index = tailStart; index <= bytes.length - 5; index += 1) {
    if (asciiAt(bytes, index, index + 5) === '%%EOF') {
      return true;
    }
  }

  return false;
}

export async function prepareBookPdf(
  file: {
    name: string;
    size: number;
    arrayBuffer(): Promise<ArrayBuffer>;
  },
): Promise<PreparedBookPdf> {
  if (!file.name.toLocaleLowerCase().endsWith('.pdf')) {
    throw new ValidationError([
      { field: 'pdf', message: '请选择扩展名为 .pdf 的文件' },
    ]);
  }

  if (!file.size) {
    throw new ValidationError([
      { field: 'pdf', message: 'PDF 文件为空，请重新选择' },
    ]);
  }

  if (file.size > MAX_BOOK_PDF_BYTES) {
    throw new ValidationError([
      {
        field: 'pdf',
        message: 'PDF 不能超过 25 MB，请压缩后再上传',
      },
    ]);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());

  if (!isPdfBytes(bytes)) {
    throw new ValidationError([
      {
        field: 'pdf',
        message: '文件内容不是有效的 PDF；请确认文件未损坏且未被更改后缀',
      },
    ]);
  }

  return { bytes };
}

function sanitizeBaseName(value: string): string {
  const withoutExtension = value.replace(/\.pdf$/i, '');
  const ascii = withoutExtension
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

  return ascii || 'book';
}

export function buildBookPdfLocation(
  originalName: string,
  nonce: string,
): BookPdfLocation {
  const safeNonce = nonce
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const prefix = safeNonce || 'upload';
  const filename = `${prefix}-${sanitizeBaseName(originalName)}.pdf`;

  return {
    repositoryPath: `public/files/books/${filename}`,
    referencePath: `/files/books/${filename}`,
  };
}

export function buildPdfFirstPageCoverName(
  originalName: string,
  extension: 'webp' | 'png',
): string {
  const base =
    sanitizeBaseName(originalName).slice(0, 28).replace(/-+$/g, '') || 'book';

  return `${base}-first-page.${extension}`;
}
