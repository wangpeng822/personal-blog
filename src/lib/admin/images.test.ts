import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGE_BYTES,
  buildImageLocation,
  detectRasterImageType,
  prepareRasterImage,
} from './images';
import { ValidationError } from './validation';

function pngBytes(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]);
}

describe('image type detection', () => {
  it('detects supported raster formats by magic bytes', () => {
    expect(detectRasterImageType(pngBytes())).toBe('png');
    expect(detectRasterImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'jpg',
    );
    expect(
      detectRasterImageType(
        new TextEncoder().encode('GIF89a0000000000'),
      ),
    ).toBe('gif');
    expect(
      detectRasterImageType(
        new TextEncoder().encode('RIFF0000WEBP0000'),
      ),
    ).toBe('webp');
    expect(
      detectRasterImageType(
        new TextEncoder().encode('\u0000\u0000\u0000\u001cftypavif0000000000000000'),
      ),
    ).toBe('avif');
  });

  it('rejects SVG, HTML and unknown content', () => {
    expect(
      detectRasterImageType(
        new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      ),
    ).toBeNull();
    expect(
      detectRasterImageType(new TextEncoder().encode('<html><script></script>')),
    ).toBeNull();
  });
});

describe('image upload preparation', () => {
  it('rejects empty, oversized and spoofed files before upload', async () => {
    await expect(
      prepareRasterImage({
        name: 'empty.png',
        size: 0,
        arrayBuffer: async () => new ArrayBuffer(0),
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      prepareRasterImage({
        name: 'huge.png',
        size: MAX_IMAGE_BYTES + 1,
        arrayBuffer: async () => {
          throw new Error('should not read oversized file');
        },
      }),
    ).rejects.toThrow(/5 MB/);

    await expect(
      prepareRasterImage({
        name: 'fake.png',
        size: 26,
        arrayBuffer: async () =>
          new TextEncoder().encode('<svg></svg>').buffer,
      }),
    ).rejects.toThrow(/不支持 SVG/);
  });

  it('accepts a real PNG and returns the detected extension', async () => {
    const bytes = pngBytes();
    const prepared = await prepareRasterImage({
      name: 'photo.svg',
      size: bytes.byteLength,
      arrayBuffer: async () => {
        const buffer = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(buffer).set(bytes);
        return buffer;
      },
    });

    expect(prepared.extension).toBe('png');
    expect(prepared.bytes).toEqual(bytes);
  });
});

describe('image upload locations', () => {
  it('creates non-overwriting raster filenames in the right directories', () => {
    expect(
      buildImageLocation('avatar', '我的 头像.PNG', 'png', 'ABC123'),
    ).toEqual({
      repositoryPath: 'public/images/profile/abc123-image.png',
      referencePath: '/images/profile/abc123-image.png',
    });
    expect(
      buildImageLocation('post-cover', 'Local First!.webp', 'webp', 'm1z'),
    ).toEqual({
      repositoryPath: 'src/assets/posts/m1z-local-first.webp',
      referencePath: '../../assets/posts/m1z-local-first.webp',
    });
    expect(
      buildImageLocation('project-cover', 'Atlas.png', 'avif', 'p2x'),
    ).toEqual({
      repositoryPath: 'src/assets/projects/p2x-atlas.avif',
      referencePath: '../../assets/projects/p2x-atlas.avif',
    });
  });
});
