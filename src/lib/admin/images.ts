import { ValidationError } from './validation';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type RasterImageExtension = 'png' | 'jpg' | 'webp' | 'avif' | 'gif';
export type ImageUploadKind =
  | 'avatar'
  | 'post-cover'
  | 'project-cover'
  | 'book-cover';

export interface UploadFileLike {
  name: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface PreparedImage {
  bytes: Uint8Array;
  extension: RasterImageExtension;
}

export interface ImageLocation {
  repositoryPath: string;
  referencePath: string;
}

function hasBytes(
  bytes: Uint8Array,
  offset: number,
  expected: readonly number[],
): boolean {
  if (bytes.length < offset + expected.length) {
    return false;
  }

  return expected.every((value, index) => bytes[offset + index] === value);
}

function asciiAt(bytes: Uint8Array, start: number, end: number): string {
  const safeEnd = Math.min(end, bytes.length);
  let output = '';

  for (let index = start; index < safeEnd; index += 1) {
    output += String.fromCharCode(bytes[index] ?? 0);
  }

  return output;
}

function hasAsciiToken(
  bytes: Uint8Array,
  start: number,
  end: number,
  token: string,
): boolean {
  const safeEnd = Math.min(end, bytes.length);

  for (let index = start; index <= safeEnd - token.length; index += 1) {
    if (asciiAt(bytes, index, index + token.length) === token) {
      return true;
    }
  }

  return false;
}

export function detectRasterImageType(
  bytes: Uint8Array,
): RasterImageExtension | null {
  if (hasBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png';
  }

  if (hasBytes(bytes, 0, [0xff, 0xd8, 0xff])) {
    return 'jpg';
  }

  const gifHeader = asciiAt(bytes, 0, 6);

  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return 'gif';
  }

  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 12) === 'WEBP') {
    return 'webp';
  }

  if (bytes.length >= 12 && asciiAt(bytes, 4, 8) === 'ftyp') {
    const boxSize = Math.min(
      bytes.length,
      ((bytes[0] ?? 0) << 24) |
        ((bytes[1] ?? 0) << 16) |
        ((bytes[2] ?? 0) << 8) |
        (bytes[3] ?? 0),
    );

    if (
      hasAsciiToken(bytes, 8, Math.max(12, boxSize), 'avif') ||
      hasAsciiToken(bytes, 8, Math.max(12, boxSize), 'avis')
    ) {
      return 'avif';
    }
  }

  return null;
}

export async function prepareRasterImage(
  file: UploadFileLike,
): Promise<PreparedImage> {
  if (!file.size) {
    throw new ValidationError([
      { field: 'image', message: '图片文件为空，请重新选择' },
    ]);
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new ValidationError([
      {
        field: 'image',
        message: '图片不能超过 5 MB，请压缩后再上传',
      },
    ]);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = detectRasterImageType(bytes);

  if (!extension) {
    throw new ValidationError([
      {
        field: 'image',
        message: '仅支持真实的 PNG、JPEG、WebP、AVIF 或 GIF 图片，不支持 SVG',
      },
    ]);
  }

  return { bytes, extension };
}

function sanitizeBaseName(value: string): string {
  const withoutExtension = value.replace(/\.[^.]+$/, '');
  const ascii = withoutExtension
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

  return ascii || 'image';
}

export function buildImageLocation(
  kind: ImageUploadKind,
  originalName: string,
  extension: RasterImageExtension,
  nonce: string,
): ImageLocation {
  const safeNonce = nonce
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const prefix = safeNonce || 'upload';
  const filename = `${prefix}-${sanitizeBaseName(originalName)}.${extension}`;

  if (kind === 'avatar') {
    return {
      repositoryPath: `public/images/profile/${filename}`,
      referencePath: `/images/profile/${filename}`,
    };
  }

  if (kind === 'post-cover') {
    return {
      repositoryPath: `src/assets/posts/${filename}`,
      referencePath: `../../assets/posts/${filename}`,
    };
  }

  if (kind === 'book-cover') {
    return {
      repositoryPath: `src/assets/books/${filename}`,
      referencePath: `../../assets/books/${filename}`,
    };
  }

  return {
    repositoryPath: `src/assets/projects/${filename}`,
    referencePath: `../../assets/projects/${filename}`,
  };
}
