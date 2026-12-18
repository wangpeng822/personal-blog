import { parse, stringify } from 'yaml';

export interface MarkdownDocument {
  data: Record<string, unknown>;
  body: string;
}

export class FrontmatterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrontmatterError';
  }
}

export function parseMarkdownDocument(source: string): MarkdownDocument {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  if (!normalized.startsWith('---\n')) {
    throw new FrontmatterError('文件缺少以 --- 开始的 frontmatter');
  }

  const closingPattern = /^---[ \t]*$/gm;
  closingPattern.lastIndex = 3;
  const closing = closingPattern.exec(normalized);

  if (!closing) {
    throw new FrontmatterError('文件缺少结束的 --- frontmatter 分隔线');
  }

  const yamlSource = normalized.slice(4, closing.index);
  let parsed: unknown;

  try {
    parsed = parse(yamlSource);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '未知 YAML 错误';
    throw new FrontmatterError(`frontmatter YAML 解析失败：${detail}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new FrontmatterError('frontmatter 必须是一个键值对象');
  }

  let bodyStart = closing.index + closing[0].length;

  if (normalized[bodyStart] === '\n') {
    bodyStart += 1;
  }

  let body = normalized.slice(bodyStart);

  if (body.startsWith('\n')) {
    body = body.slice(1);
  }

  return {
    data: parsed as Record<string, unknown>,
    body,
  };
}

export function serializeMarkdownDocument(
  data: Record<string, unknown>,
  body: string,
): string {
  const yamlSource = stringify(data, {
    lineWidth: 0,
  }).replace(/\n+$/, '');
  const normalizedBody = body.replace(/\r\n?/g, '\n').replace(/^\n+/, '');

  if (!normalizedBody) {
    return `---\n${yamlSource}\n---\n`;
  }

  return `---\n${yamlSource}\n---\n\n${normalizedBody}${
    normalizedBody.endsWith('\n') ? '' : '\n'
  }`;
}

const MANAGED_POST_KEYS = new Set([
  'slug',
  'title',
  'description',
  'pubDate',
  'updatedDate',
  'tags',
  'featured',
  'draft',
  'cover',
]);

const MANAGED_PROJECT_KEYS = new Set([
  'slug',
  'title',
  'summary',
  'type',
  'year',
  'role',
  'status',
  'stack',
  'links',
  'featured',
  'order',
  'accent',
  'linkMode',
  'highlights',
  'updatedDate',
  'draft',
  'cover',
]);

const MANAGED_BOOK_KEYS = new Set([
  'slug',
  'title',
  'author',
  'description',
  'year',
  'tags',
  'pdf',
  'featured',
  'order',
  'updatedDate',
  'draft',
  'cover',
]);

export function pickExtraFields(
  data: Record<string, unknown>,
  managedKeys: Set<string>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).filter(([key]) => !managedKeys.has(key)),
  );
}

export function getPostExtraFields(
  data: Record<string, unknown>,
): Record<string, unknown> {
  return pickExtraFields(data, MANAGED_POST_KEYS);
}

export function getProjectExtraFields(
  data: Record<string, unknown>,
): Record<string, unknown> {
  return pickExtraFields(data, MANAGED_PROJECT_KEYS);
}

export function getBookExtraFields(
  data: Record<string, unknown>,
): Record<string, unknown> {
  return pickExtraFields(data, MANAGED_BOOK_KEYS);
}
