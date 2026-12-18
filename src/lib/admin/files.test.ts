import { describe, expect, it } from 'vitest';
import {
  MAX_BOOK_PDF_BYTES,
  buildBookPdfLocation,
  isPdfBytes,
  prepareBookPdf,
} from './files';

const encoder = new TextEncoder();

function makePdf(body = '1 0 obj\n<<>>\nendobj'): Uint8Array {
  return encoder.encode(`%PDF-1.7\n${body}\n%%EOF\n`);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

describe('PDF upload preparation', () => {
  it('accepts a real PDF header plus EOF marker', async () => {
    const bytes = makePdf();
    const prepared = await prepareBookPdf({
      name: 'Java 后端笔记.pdf',
      size: bytes.length,
      arrayBuffer: async () => toArrayBuffer(bytes),
    });

    expect(isPdfBytes(prepared.bytes)).toBe(true);
    expect(prepared.bytes.byteLength).toBe(bytes.byteLength);
  });

  it('rejects renamed fake files and incomplete PDFs', () => {
    expect(isPdfBytes(encoder.encode('not a pdf at all'))).toBe(false);
    expect(isPdfBytes(encoder.encode('%PDF-1.7\nmissing-end-marker'))).toBe(false);
    expect(isPdfBytes(encoder.encode('hello %PDF-1.7\n%%EOF'))).toBe(false);
  });

  it('enforces .pdf extension, non-empty content and the 25 MB limit', async () => {
    const bytes = makePdf();
    const valid = {
      name: 'guide.pdf',
      size: bytes.length,
      arrayBuffer: async () => toArrayBuffer(bytes),
    };

    await expect(
      prepareBookPdf({ ...valid, name: 'guide.pdf.exe' }),
    ).rejects.toThrow(/\.pdf/);
    await expect(
      prepareBookPdf({ ...valid, size: 0 }),
    ).rejects.toThrow(/为空/);
    await expect(
      prepareBookPdf({ ...valid, size: MAX_BOOK_PDF_BYTES + 1 }),
    ).rejects.toThrow(/25 MB/);
    await expect(
      prepareBookPdf({
        ...valid,
        arrayBuffer: async () => encoder.encode('fake').buffer,
      }),
    ).rejects.toThrow(/不是有效的 PDF/);
  });

  it('builds a scoped random PDF path without trusting non-ASCII names', () => {
    const location = buildBookPdfLocation('《Java 后端》.pdf', 'Abc123-XYZ');
    expect(location).toEqual({
      repositoryPath: 'public/files/books/abc123-xyz-java.pdf',
      referencePath: '/files/books/abc123-xyz-java.pdf',
    });
  });
});
