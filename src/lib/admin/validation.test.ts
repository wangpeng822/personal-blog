import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isAllowedImageWritePath,
  isAllowedWritePath,
  isManagedTextPath,
  isPdfFirstPageCoverPath,
} from './paths';
import { buildPdfFirstPageCoverName } from './files';
import {
  ValidationError,
  parseListInput,
  suggestAsciiSlug,
  validateConnectionInput,
  validateBookData,
  validatePostData,
  validateProfileData,
  validateProjectData,
} from './validation';

const TEST_FG_TOKEN = [
  'github',
  'pat',
  'test',
  'only',
  'validation',
  '0000000000000000',
].join('_');
const TEST_CLASSIC_TOKEN = [
  'ghp',
  'test',
  'only',
  'validation',
  '0000000000000000',
].join('_');

const profileFixture = {
  name: '行星',
  englishName: 'Lin Shen',
  initials: 'LS',
  role: '独立开发者',
  location: '中国 · 杭州',
  timezone: 'UTC+8',
  availability: '开放合作',
  since: '2022',
  email: 'zhouxingxing822@Gmail.com',
  avatar: '/images/profile/avatar.svg',
  shortBio: '这是一个至少十个字符的首页简介，用于测试。',
  heroBio: '这是一个至少十个字符的关于页开场介绍，用于测试。',
  aboutLead: '首页底部的个人介绍。',
  aboutBio: '我相信持续构建与公开分享。',
  skills: ['TypeScript', 'Rust'],
  focus: [{ label: '正在构建', value: '一个本地优先工具。' }],
  timeline: [
    {
      period: '2025 — 现在',
      title: '独立开发者',
      organization: 'Self-employed',
      description: '全职构建产品。',
    },
  ],
  socials: [
    {
      label: 'GitHub',
      url: 'https://github.com/wangpeng822',
      icon: 'github',
      handle: '@wangpeng822',
    },
  ],
};

const postFixture = {
  title: '本地优先同步引擎',
  description: '这是一段满足十个字符要求的文章摘要，用于验证。',
  pubDate: '2026-12-18',
  tags: ['Architecture', 'TypeScript'],
  featured: true,
  draft: false,
};

const projectFixture = {
  title: 'Atlas Notes',
  summary: '一个满足十个字符要求的项目简介，用于验证。',
  type: 'product',
  year: '2025—2026',
  role: '独立开发',
  status: 'building',
  stack: ['TypeScript', 'SQLite'],
  links: { repo: 'https://github.com/wangpeng822/atlas-notes' },
  featured: true,
  order: 1,
  accent: 'blue',
  linkMode: 'internal',
  highlights: ['离线完成全部核心编辑。'],
  updatedDate: '2026-12-18',
  draft: false,
};

const bookFixture = {
  title: 'Java 后端工程实践笔记',
  author: '行星',
  description: '整理 Java 后端、Python、Linux 与中间件实践的长篇技术书籍。',
  year: '2026',
  tags: ['Java', '后端', 'Linux'],
  pdf: '/files/books/backend-notes.pdf',
  featured: true,
  order: 1,
  updatedDate: '2026-12-18',
  draft: false,
};

describe('profile validation', () => {
  it('validates and normalizes the real profile.json', () => {
    const raw = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/data/profile.json'), 'utf8'),
    );
    const profile = validateProfileData(raw);

    expect(profile.name).toBe(String(raw.name).trim());
    expect(profile.location).toBe(String(raw.location).trim());
    expect(profile.avatar).toBe(raw.avatar);
    expect(profile.email).toBe(raw.email);
    expect(
      profile.socials.some(
        (social) => social.url === 'https://github.com/wangpeng822',
      ),
    ).toBe(true);
  });

  it('trims strings and accepts mailto social links', () => {
    const profile = validateProfileData({
      ...profileFixture,
      name: '  行星  ',
      socials: [
        {
          label: 'Email',
          url: 'mailto:zhouxingxing822@Gmail.com',
          icon: 'mail',
          handle: 'zhouxingxing822@Gmail.com',
        },
      ],
    });

    expect(profile.name).toBe('行星');
    expect(profile.socials[0]?.url).toMatch(/^mailto:/);
  });

  it('rejects unsafe social URLs and invalid avatars', () => {
    expect(() =>
      validateProfileData({
        ...profileFixture,
        socials: [
          {
            label: 'XSS',
            url: 'javascript:alert(1)',
            icon: 'x',
            handle: '',
          },
        ],
      }),
    ).toThrow(/https/);
    expect(() =>
      validateProfileData({
        ...profileFixture,
        avatar: 'https://evil.example/avatar.png',
      }),
    ).toThrow(/头像路径/);
  });

  it('reports multiple validation issues together', () => {
    try {
      validateProfileData({
        ...profileFixture,
        name: '',
        email: 'bad-email',
      });
      throw new Error('should have failed');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).issues.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('post validation', () => {
  it('accepts a valid post and normalizes dates', () => {
    const data = validatePostData({
      ...postFixture,
      pubDate: new Date('2026-12-18T00:00:00.000Z'),
      updatedDate: '2026-12-20T09:30:00.000Z',
      cover: '../../assets/posts/cover.webp',
    });

    expect(data.pubDate).toBe('2026-12-18');
    expect(data.updatedDate).toBe('2026-12-20');
    expect(data.cover).toBe('../../assets/posts/cover.webp');
  });

  it('enforces title, summary, tag and date rules', () => {
    expect(() =>
      validatePostData({
        ...postFixture,
        title: 'x',
        description: '太短',
        tags: [],
        pubDate: '2026-02-31',
      }),
    ).toThrow(ValidationError);
    expect(() =>
      validatePostData({
        ...postFixture,
        updatedDate: '2026-12-17',
      }),
    ).toThrow(/不能早于/);
    expect(() =>
      validatePostData({
        ...postFixture,
        tags: ['Rust', 'rust'],
      }),
    ).toThrow(/不能重复/);
  });

  it('rejects unsafe cover paths and invalid custom slugs', () => {
    expect(() =>
      validatePostData({
        ...postFixture,
        cover: 'https://tracker.example/cover.png',
        slug: 'Bad Slug',
      }),
    ).toThrow(ValidationError);
  });
});

describe('project validation', () => {
  it('accepts a valid project and numeric year', () => {
    const data = validateProjectData({
      ...projectFixture,
      year: 2026,
      order: 2,
    });

    expect(data.year).toBe('2026');
    expect(data.order).toBe(2);
    expect(data.links?.repo).toBe(
      'https://github.com/wangpeng822/atlas-notes',
    );
  });

  it('requires a primary link in external mode', () => {
    expect(() =>
      validateProjectData({
        ...projectFixture,
        linkMode: 'external',
        links: { demo: 'https://example.com' },
      }),
    ).toThrow(/主链接/);
  });

  it('rejects unsafe protocols and out-of-range fields', () => {
    expect(() =>
      validateProjectData({
        ...projectFixture,
        links: { repo: 'javascript:alert(1)' },
      }),
    ).toThrow(/http/);
    expect(() =>
      validateProjectData({
        ...projectFixture,
        order: 1000,
        year: '26',
        stack: [],
      }),
    ).toThrow(ValidationError);
  });
});

describe('book validation', () => {
  it('accepts a title-only book and omits empty optional fields', () => {
    const data = validateBookData({ title: '只填书名的书' });

    expect(data).toEqual({
      title: '只填书名的书',
      featured: false,
      draft: false,
    });
  });

  it('keeps only the title required and limited to 80 characters', () => {
    expect(() => validateBookData({ title: '   ' })).toThrow(/不能为空/);
    expect(() => validateBookData({ title: '书'.repeat(81) })).toThrow(
      /不能超过 80/,
    );
    expect(validateBookData({ title: '书'.repeat(80) }).title).toHaveLength(80);
  });

  it('accepts optional metadata without length or count limits', () => {
    const data = validateBookData({
      ...bookFixture,
      author: '作'.repeat(120),
      description: '简'.repeat(800),
      year: '长期维护版',
      tags: Array.from({ length: 12 }, (_, index) => `标签${index}-${'长'.repeat(50)}`),
      order: 2,
    });

    expect(data.author).toHaveLength(120);
    expect(data.description).toHaveLength(800);
    expect(data.year).toBe('长期维护版');
    expect(data.tags).toHaveLength(12);
    expect(data.pdf).toBe('/files/books/backend-notes.pdf');
    expect(data.order).toBe(2);
  });

  it('accepts a numeric year and duplicate tags', () => {
    const data = validateBookData({
      ...bookFixture,
      year: 2026,
      tags: ['Java', 'java'],
    });

    expect(data.year).toBe('2026');
    expect(data.tags).toEqual(['Java', 'java']);
  });

  it('rejects unsafe PDF and cover paths when provided', () => {
    expect(() =>
      validateBookData({ ...bookFixture, pdf: '/files/books/../secret.pdf' }),
    ).toThrow(/文件路径/);
    expect(() =>
      validateBookData({
        ...bookFixture,
        cover: '../../assets/posts/cover.png',
      }),
    ).toThrow(/封面/);
  });

  it('keeps slug and optional date format validation', () => {
    expect(() =>
      validateBookData({
        ...bookFixture,
        slug: 'Bad Slug',
        updatedDate: '2026-02-31',
      }),
    ).toThrow(ValidationError);
  });
});

describe('PDF first-page cover helpers', () => {
  it('builds a safe filename from Latin and non-Latin PDF names', () => {
    expect(buildPdfFirstPageCoverName('Backend Notes.pdf', 'webp')).toBe(
      'backend-notes-first-page.webp',
    );
    expect(buildPdfFirstPageCoverName('Java 后端手册.pdf', 'png')).toBe(
      'java-first-page.png',
    );
    expect(buildPdfFirstPageCoverName('中文书名.pdf', 'webp')).toBe(
      'book-first-page.webp',
    );
  });

  it('recognizes only first-page book cover paths', () => {
    expect(
      isPdfFirstPageCoverPath(
        '../../assets/books/m9abc-backend-notes-first-page.webp',
      ),
    ).toBe(true);
    expect(
      isPdfFirstPageCoverPath('../../assets/books/backend-notes-cover.webp'),
    ).toBe(false);
    expect(
      isPdfFirstPageCoverPath('../../assets/posts/book-first-page.webp'),
    ).toBe(false);
  });
});

describe('connection and helper validation', () => {
  it('accepts a fine-grained token with a scoped repository and branch', () => {
    const result = validateConnectionInput({
      token: TEST_FG_TOKEN,
      repo: 'wangpeng822/personal-blog',
      branch: 'main',
    });

    expect(result).toEqual({
      token: TEST_FG_TOKEN,
      owner: 'wangpeng822',
      repo: 'personal-blog',
      branch: 'main',
    });
  });

  it('rejects classic tokens, malformed repos and invalid branch names', () => {
    expect(() =>
      validateConnectionInput({
        token: TEST_CLASSIC_TOKEN,
        repo: 'wangpeng822/personal-blog',
      }),
    ).toThrow(/Fine-grained/);
    expect(() =>
      validateConnectionInput({
        token: TEST_FG_TOKEN,
        repo: 'not-a-repository',
      }),
    ).toThrow(/owner\/repository/);
    expect(() =>
      validateConnectionInput({
        token: TEST_FG_TOKEN,
        repo: 'wangpeng822/personal-blog',
        branch: '../main',
      }),
    ).toThrow(/分支/);
  });

  it('parses comma/newline lists and suggests ASCII slugs', () => {
    expect(parseListInput('Rust, TypeScript\n中文，SQLite')).toEqual([
      'Rust',
      'TypeScript',
      '中文',
      'SQLite',
    ]);
    expect(suggestAsciiSlug('Local-first Sync Engine!', 'post', '2026-12-18')).toBe(
      'local-first-sync-engine',
    );
    expect(suggestAsciiSlug('本地优先同步', 'post', '2026-12-18')).toBe(
      'post-20261218',
    );
  });
});

describe('write path whitelist', () => {
  it('allows only managed content and known image directories', () => {
    expect(isAllowedWritePath('src/data/profile.json')).toBe(true);
    expect(isAllowedWritePath('src/content/about/about.mdx')).toBe(true);
    expect(isAllowedWritePath('src/data/github-projects-hidden.json')).toBe(true);
    expect(isAllowedWritePath('src/data/github-projects-sync-request.json')).toBe(true);
    expect(isAllowedWritePath('src/data/github-projects.json')).toBe(false);
    expect(isAllowedWritePath('src/content/posts/new-post.mdx')).toBe(true);
    expect(isAllowedWritePath('src/content/projects/atlas-notes.md')).toBe(true);
    expect(isAllowedWritePath('src/content/books/backend-notes.mdx')).toBe(true);
    expect(isAllowedWritePath('src/assets/posts/new-cover.webp')).toBe(true);
    expect(isAllowedWritePath('src/assets/projects/cover.png')).toBe(true);
    expect(isAllowedWritePath('src/assets/books/backend-notes.webp')).toBe(true);
    expect(isAllowedWritePath('public/files/books/hash-backend-notes.pdf')).toBe(true);
    expect(isAllowedWritePath('public/images/profile/avatar-new.avif')).toBe(true);

    expect(isAllowedWritePath('.github/workflows/deploy.yml')).toBe(false);
    expect(isAllowedWritePath('src/content/posts/../evil.mdx')).toBe(false);
    expect(isAllowedWritePath('src/assets/posts/cover.svg')).toBe(false);
    expect(isAllowedWritePath('public/files/books/guide.exe')).toBe(false);
    expect(isAllowedWritePath('public/files/books/locked.pdf.exe')).toBe(false);
    expect(isAllowedWritePath('public/files/books/sub/guide.pdf')).toBe(false);
    expect(isAllowedWritePath('public/images/profile/avatar.svg')).toBe(false);
    expect(isAllowedWritePath('package.json')).toBe(false);
  });

  it('distinguishes managed text paths from image upload paths', () => {
    expect(isManagedTextPath('src/content/posts/hello.mdx')).toBe(true);
    expect(isManagedTextPath('src/content/books/hello.mdx')).toBe(true);
    expect(isManagedTextPath('src/data/github-projects.json')).toBe(true);
    expect(isManagedTextPath('src/data/github-projects-hidden.json')).toBe(true);
    expect(isManagedTextPath('src/data/github-projects-sync-request.json')).toBe(true);
    expect(isManagedTextPath('src/content/posts/hello.txt')).toBe(false);
    expect(isAllowedImageWritePath('src/assets/posts/new.webp')).toBe(true);
    expect(isAllowedImageWritePath('public/images/profile/new.gif')).toBe(true);
  });
});
