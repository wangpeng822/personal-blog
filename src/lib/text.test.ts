import { describe, expect, it } from 'vitest';
import {
  calculateReadingTime,
  formatDate,
  slugify,
  stripMarkdown,
  toDateString,
} from './text';

describe('slugify', () => {
  it('creates URL-friendly slugs from English phrases', () => {
    expect(slugify('  Local-First Sync Engine!  ')).toBe(
      'local-first-sync-engine',
    );
    expect(slugify('CI / CD')).toBe('ci-cd');
  });

  it('preserves Chinese characters while removing punctuation', () => {
    expect(slugify('系统设计：本地优先')).toBe('系统设计-本地优先');
  });
});

describe('stripMarkdown', () => {
  it('removes code fences, links and markup', () => {
    const markdown = [
      '# 标题',
      '',
      '这里有 [一个链接](https://example.com) 和 `inline code`。',
      '',
      '```ts',
      'const value = 42;',
      '```',
    ].join('\n');

    const plainText = stripMarkdown(markdown);

    expect(plainText).toContain('标题');
    expect(plainText).toContain('一个链接');
    expect(plainText).not.toContain('const value');
    expect(plainText).not.toContain('https://example.com');
  });
});

describe('calculateReadingTime', () => {
  it('returns at least one minute', () => {
    expect(calculateReadingTime('短短一句话。')).toBe(1);
  });

  it('scales with Chinese characters and English words', () => {
    const content = '技术写作'.repeat(100);
    expect(calculateReadingTime(content)).toBe(2);
  });
});

describe('date formatting', () => {
  const date = new Date('2026-12-18T00:00:00.000Z');

  it('formats dates for display', () => {
    expect(formatDate(date)).toBe('2026.12.18');
  });

  it('formats ISO dates for attributes and metadata', () => {
    expect(toDateString(date)).toBe('2026-12-18');
  });
});
