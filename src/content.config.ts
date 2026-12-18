import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { slugify } from './lib/text';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function resolveEntryId({
  entry,
  data,
}: {
  entry: string;
  data: Record<string, unknown>;
}): string {
  const customSlug = typeof data.slug === 'string' ? data.slug.trim() : '';

  if (customSlug) {
    return customSlug;
  }

  const filename = entry.replace(/\.(?:md|mdx)$/i, '');
  return slugify(filename);
}

const postSchema = z
  .object({
    slug: z
      .string()
      .regex(
        SLUG_PATTERN,
        'slug 只能包含小写英文字母、数字与连字符，例如 local-first-sync',
      )
      .optional(),
    title: z.string().trim().min(2, '标题至少需要 2 个字符').max(80, '标题不能超过 80 个字符'),
    description: z
      .string()
      .trim()
      .min(10, '摘要至少需要 10 个字符')
      .max(240, '摘要不能超过 240 个字符'),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    tags: z
      .array(z.string().trim().min(1).max(30))
      .min(1, '至少需要 1 个标签')
      .max(5, '最多允许 5 个标签')
      .refine(
        (tags) =>
          new Set(tags.map((tag) => tag.toLocaleLowerCase())).size === tags.length,
        '标签不能重复',
      ),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  })
  .superRefine((value, context) => {
    if (
      value.updatedDate &&
      value.updatedDate.getTime() < value.pubDate.getTime()
    ) {
      context.addIssue({
        code: 'custom',
        path: ['updatedDate'],
        message: 'updatedDate 不能早于 pubDate',
      });
    }
  });

const projectLinksSchema = z
  .object({
    primary: z.string().trim().min(1).optional(),
    demo: z.string().trim().min(1).optional(),
    repo: z.string().trim().min(1).optional(),
    article: z.string().trim().min(1).optional(),
  })
  .optional();

const projectSchema = z
  .object({
    slug: z
      .string()
      .regex(
        SLUG_PATTERN,
        'slug 只能包含小写英文字母、数字与连字符，例如 atlas-notes',
      )
      .optional(),
    title: z.string().trim().min(1, '项目名称不能为空').max(60, '项目名称不能超过 60 个字符'),
    summary: z
      .string()
      .trim()
      .min(10, '项目简介至少需要 10 个字符')
      .max(160, '项目简介不能超过 160 个字符'),
    type: z.enum(['product', 'open-source', 'experiment', 'client']),
    year: z.preprocess(
      (value) => (typeof value === 'number' ? String(value) : value),
      z
        .string()
        .trim()
        .regex(/^\d{4}(?:[—–-]\d{4})?$/, '年份格式应为 2026 或 2025—2026'),
    ),
    role: z.string().trim().min(1).max(40),
    status: z.enum(['live', 'building', 'archived']),
    stack: z
      .array(z.string().trim().min(1).max(24))
      .min(1, '至少需要填写 1 项技术栈')
      .max(8, '最多允许 8 项技术栈'),
    links: projectLinksSchema,
    featured: z.boolean().default(false),
    order: z.number().int().min(0).max(999).optional(),
    accent: z.enum(['blue', 'lime', 'coral', 'lavender', 'ink']).default('blue'),
    linkMode: z.enum(['internal', 'external']).default('internal'),
    highlights: z
      .array(z.string().trim().min(1).max(80))
      .max(4, '最多允许 4 条项目亮点')
      .default([]),
    updatedDate: z.coerce.date().optional(),
    draft: z.boolean().default(false),
  })
  .superRefine((value, context) => {
    if (value.linkMode === 'external' && !value.links?.primary) {
      context.addIssue({
        code: 'custom',
        path: ['links', 'primary'],
        message: 'linkMode 为 external 时必须配置 links.primary',
      });
    }
  });

const aboutSchema = z.object({
  title: z.string().trim().min(1).default('关于我'),
});

const optionalText = z.preprocess(
  (value) => {
    if (value === null) {
      return undefined;
    }

    if (typeof value === 'number') {
      return String(value);
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed || undefined;
    }

    return value;
  },
  z.string().optional(),
);

const bookTagsSchema = z
  .preprocess(
    (value) =>
      Array.isArray(value)
        ? value.filter(
            (tag) => typeof tag !== 'string' || tag.trim().length > 0,
          )
        : value,
    z.array(z.string().trim()),
  )
  .default([]);

const bookSchema = z.object({
  slug: z
    .string()
    .regex(
      SLUG_PATTERN,
      'slug 只能包含小写英文字母、数字与连字符，例如 backend-notes',
    )
    .optional(),
  title: z.string().trim().min(1, '书籍名称不能为空').max(80, '书籍名称不能超过 80 个字符'),
  author: optionalText,
  description: optionalText,
  year: optionalText,
  tags: bookTagsSchema,
  pdf: optionalText.refine(
    (value) =>
      !value ||
      /^\/files\/books\/[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?\.pdf$/.test(value),
    'PDF 路径必须位于 /files/books/ 且使用小写英文、数字、连字符与 .pdf 后缀',
  ),
  featured: z.boolean().default(false),
  order: z.number().int().min(0).max(999).optional(),
  updatedDate: z.coerce.date().optional(),
  draft: z.boolean().default(false),
});

export const collections = {
  posts: defineCollection({
    loader: glob({
      pattern: '*.{md,mdx}',
      base: './src/content/posts',
      generateId: resolveEntryId,
    }),
    schema: ({ image }) =>
      postSchema.extend({
        cover: image().optional(),
      }),
  }),
  projects: defineCollection({
    loader: glob({
      pattern: '*.{md,mdx}',
      base: './src/content/projects',
      generateId: resolveEntryId,
    }),
    schema: ({ image }) =>
      projectSchema.extend({
        cover: image().optional(),
      }),
  }),
  books: defineCollection({
    loader: glob({
      pattern: '*.{md,mdx}',
      base: './src/content/books',
      generateId: resolveEntryId,
    }),
    schema: ({ image }) =>
      bookSchema.extend({
        cover: image().optional(),
      }),
  }),
  about: defineCollection({
    loader: glob({
      pattern: '*.mdx',
      base: './src/content/about',
    }),
    schema: aboutSchema,
  }),
};
