import {
  isAllowedBookCoverPath,
  isAllowedBookPdfPath,
  isAllowedPostCoverPath,
  isAllowedProfileAvatarPath,
  isAllowedProjectCoverPath,
  isValidSlug,
} from './paths';
import type {
  AboutData,
  BookData,
  FocusItem,
  PostData,
  ProfileData,
  ProjectAccent,
  ProjectData,
  ProjectLinkMode,
  ProjectLinks,
  ProjectStatus,
  ProjectType,
  SocialIcon,
  SocialLink,
  TimelineItem,
} from './types';

export interface ValidationIssue {
  field: string;
  message: string;
}

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(issues.map((issue) => issue.message).join('\n'));
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

class IssueCollector {
  readonly items: ValidationIssue[] = [];

  add(field: string, message: string): void {
    this.items.push({ field, message });
  }

  throwIfAny(): void {
    if (this.items.length > 0) {
      throw new ValidationError(this.items);
    }
  }
}

function asRecord(
  value: unknown,
  label: string,
  issues: IssueCollector,
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.add(label, `${label}必须是一个对象`);
    return {};
  }

  return value as Record<string, unknown>;
}

function readString(
  source: Record<string, unknown>,
  key: string,
  label: string,
  issues: IssueCollector,
): string {
  const value = source[key];

  if (typeof value !== 'string') {
    issues.add(key, `${label}必须是文本`);
    return '';
  }

  return value.trim();
}

function readOptionalString(
  source: Record<string, unknown>,
  key: string,
  label: string,
  issues: IssueCollector,
): string | undefined {
  const value = source[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'string') {
    issues.add(key, `${label}必须是文本`);
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed || undefined;
}

function checkLength(
  value: string,
  field: string,
  label: string,
  min: number,
  max: number,
  issues: IssueCollector,
): void {
  if (value.length < min) {
    issues.add(
      field,
      min === 1 ? `${label}不能为空` : `${label}至少需要 ${min} 个字符`,
    );
  }

  if (value.length > max) {
    issues.add(field, `${label}不能超过 ${max} 个字符`);
  }
}

function readBoolean(
  source: Record<string, unknown>,
  key: string,
  label: string,
  defaultValue: boolean,
  issues: IssueCollector,
): boolean {
  const value = source[key];

  if (value === undefined) {
    return defaultValue;
  }

  if (typeof value !== 'boolean') {
    issues.add(key, `${label}必须是布尔值`);
    return defaultValue;
  }

  return value;
}

function readStringArray(
  source: Record<string, unknown>,
  key: string,
  label: string,
  issues: IssueCollector,
  required = false,
): string[] {
  const value = source[key];

  if (value === undefined && !required) {
    return [];
  }

  if (!Array.isArray(value)) {
    issues.add(key, `${label}必须是列表`);
    return [];
  }

  return value.map((entry, index) => {
    if (typeof entry !== 'string') {
      issues.add(`${key}.${index}`, `${label}的第 ${index + 1} 项必须是文本`);
      return '';
    }

    return entry.trim();
  });
}

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (!match) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function normalizeDateValue(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return undefined;
    }

    return value.toISOString().slice(0, 10);
  }

  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/.exec(trimmed);
  const datePart = match?.[1];

  return datePart && isCalendarDate(datePart) ? datePart : undefined;
}

function readRequiredDate(
  source: Record<string, unknown>,
  key: string,
  label: string,
  issues: IssueCollector,
): string {
  const value = source[key];
  const normalized = normalizeDateValue(value);

  if (!normalized) {
    issues.add(key, `${label}格式不正确，请使用 YYYY-MM-DD`);
    return '';
  }

  return normalized;
}

function readOptionalDate(
  source: Record<string, unknown>,
  key: string,
  label: string,
  issues: IssueCollector,
): string | undefined {
  const value = source[key];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  const normalized = normalizeDateValue(value);

  if (!normalized) {
    issues.add(key, `${label}格式不正确，请使用 YYYY-MM-DD`);
  }

  return normalized;
}

const SOCIAL_ICONS: SocialIcon[] = ['github', 'x', 'mail', 'rss'];
const PROJECT_TYPES: ProjectType[] = [
  'product',
  'open-source',
  'experiment',
  'client',
];
const PROJECT_STATUSES: ProjectStatus[] = ['live', 'building', 'archived'];
const PROJECT_ACCENTS: ProjectAccent[] = [
  'blue',
  'lime',
  'coral',
  'lavender',
  'ink',
];
const PROJECT_LINK_MODES: ProjectLinkMode[] = ['internal', 'external'];

export function validateProfileData(input: unknown): ProfileData {
  const issues = new IssueCollector();
  const source = asRecord(input, '个人资料', issues);
  const name = readString(source, 'name', '姓名', issues);
  const englishName = readString(source, 'englishName', '英文名', issues);
  const initials = readString(source, 'initials', '姓名缩写', issues);
  const role = readString(source, 'role', '身份', issues);
  const location = readString(source, 'location', '所在地', issues);
  const timezone = readString(source, 'timezone', '时区', issues);
  const availability = readString(source, 'availability', '当前状态', issues);
  const since = readString(source, 'since', '开始年份', issues);
  const email = readString(source, 'email', '邮箱', issues);
  const avatar = readString(source, 'avatar', '头像路径', issues);
  const shortBio = readString(source, 'shortBio', '首页短简介', issues);
  const heroBio = readString(source, 'heroBio', '关于页开场简介', issues);
  const aboutLead = readString(source, 'aboutLead', '首页介绍', issues);
  const aboutBio = readString(source, 'aboutBio', '个人理念', issues);

  checkLength(name, 'name', '姓名', 1, 40, issues);
  checkLength(englishName, 'englishName', '英文名', 0, 80, issues);
  checkLength(initials, 'initials', '姓名缩写', 1, 4, issues);
  checkLength(role, 'role', '身份', 1, 60, issues);
  checkLength(location, 'location', '所在地', 1, 60, issues);
  checkLength(timezone, 'timezone', '时区', 1, 30, issues);
  checkLength(availability, 'availability', '当前状态', 1, 60, issues);
  checkLength(since, 'since', '开始年份', 1, 12, issues);
  checkLength(email, 'email', '邮箱', 1, 120, issues);

  if (
    email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    issues.add('email', '邮箱格式不正确');
  }

  if (avatar && !isAllowedProfileAvatarPath(avatar)) {
    issues.add('avatar', '头像路径必须位于 /images/profile/ 且使用受支持的图片格式');
  }

  checkLength(shortBio, 'shortBio', '首页短简介', 10, 500, issues);
  checkLength(heroBio, 'heroBio', '关于页开场简介', 10, 800, issues);
  checkLength(aboutLead, 'aboutLead', '首页介绍', 1, 1000, issues);
  checkLength(aboutBio, 'aboutBio', '个人理念', 1, 1000, issues);

  const skills = readStringArray(source, 'skills', '技能', issues).filter(
    Boolean,
  );

  if (skills.length > 20) {
    issues.add('skills', '技能最多允许 20 项');
  }

  skills.forEach((skill, index) => {
    checkLength(skill, `skills.${index}`, `第 ${index + 1} 项技能`, 1, 30, issues);
  });

  const focusSource = source.focus ?? [];
  const focus: FocusItem[] = [];

  if (!Array.isArray(focusSource)) {
    issues.add('focus', '近况卡片必须是列表');
  } else {
    if (focusSource.length > 6) {
      issues.add('focus', '近况卡片最多允许 6 项');
    }

    focusSource.forEach((entry, index) => {
      const item = asRecord(entry, `第 ${index + 1} 项近况`, issues);
      const label = readString(item, 'label', `近况 ${index + 1} 的标题`, issues);
      const value = readString(item, 'value', `近况 ${index + 1} 的内容`, issues);
      checkLength(label, `focus.${index}.label`, '近况标题', 1, 30, issues);
      checkLength(value, `focus.${index}.value`, '近况内容', 1, 180, issues);
      focus.push({ label, value });
    });
  }

  const timelineSource = source.timeline ?? [];
  const timeline: TimelineItem[] = [];

  if (!Array.isArray(timelineSource)) {
    issues.add('timeline', '经历必须是列表');
  } else {
    if (timelineSource.length > 10) {
      issues.add('timeline', '经历最多允许 10 项');
    }

    timelineSource.forEach((entry, index) => {
      const item = asRecord(entry, `第 ${index + 1} 项经历`, issues);
      const period = readString(item, 'period', `经历 ${index + 1} 的时间`, issues);
      const title = readString(item, 'title', `经历 ${index + 1} 的职位`, issues);
      const organization = readString(
        item,
        'organization',
        `经历 ${index + 1} 的组织`,
        issues,
      );
      const description = readString(
        item,
        'description',
        `经历 ${index + 1} 的描述`,
        issues,
      );
      checkLength(period, `timeline.${index}.period`, '经历时间', 1, 40, issues);
      checkLength(title, `timeline.${index}.title`, '经历职位', 1, 80, issues);
      checkLength(
        organization,
        `timeline.${index}.organization`,
        '经历组织',
        1,
        80,
        issues,
      );
      checkLength(
        description,
        `timeline.${index}.description`,
        '经历描述',
        1,
        320,
        issues,
      );
      timeline.push({ period, title, organization, description });
    });
  }

  const socialsSource = source.socials ?? [];
  const socials: SocialLink[] = [];

  if (!Array.isArray(socialsSource)) {
    issues.add('socials', '社交链接必须是列表');
  } else {
    if (socialsSource.length > 8) {
      issues.add('socials', '社交链接最多允许 8 项');
    }

    socialsSource.forEach((entry, index) => {
      const item = asRecord(entry, `第 ${index + 1} 个社交链接`, issues);
      const label = readString(item, 'label', `社交链接 ${index + 1} 的名称`, issues);
      const url = readString(item, 'url', `社交链接 ${index + 1} 的地址`, issues);
      const handle = readString(item, 'handle', `社交链接 ${index + 1} 的账号`, issues);
      const iconValue = item.icon;
      const icon = SOCIAL_ICONS.includes(iconValue as SocialIcon)
        ? (iconValue as SocialIcon)
        : 'github';

      if (!SOCIAL_ICONS.includes(iconValue as SocialIcon)) {
        issues.add(`socials.${index}.icon`, '请选择受支持的社交图标');
      }

      checkLength(label, `socials.${index}.label`, '社交链接名称', 1, 30, issues);
      checkLength(handle, `socials.${index}.handle`, '社交账号', 0, 100, issues);

      if (!isSafeSocialUrl(url)) {
        issues.add(
          `socials.${index}.url`,
          '社交链接必须以 https://、http:// 或 mailto: 开头',
        );
      }

      socials.push({ label, url, icon, handle });
    });
  }

  issues.throwIfAny();

  return {
    name,
    englishName,
    initials,
    role,
    location,
    timezone,
    availability,
    since,
    email,
    avatar,
    shortBio,
    heroBio,
    aboutLead,
    aboutBio,
    skills,
    focus,
    timeline,
    socials,
  };
}

function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isSafeSocialUrl(value: string): boolean {
  if (value.startsWith('mailto:')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.slice('mailto:'.length));
  }

  return isSafeHttpUrl(value);
}

export function validateAboutData(input: unknown): AboutData {
  const issues = new IssueCollector();
  const source = asRecord(input, '关于页', issues);
  const title = readString(source, 'title', '关于页标题', issues);
  checkLength(title, 'title', '关于页标题', 1, 60, issues);
  issues.throwIfAny();
  return { title };
}

export function validatePostData(input: unknown): PostData {
  const issues = new IssueCollector();
  const source = asRecord(input, '文章 frontmatter', issues);
  const title = readString(source, 'title', '文章标题', issues);
  const description = readString(source, 'description', '文章摘要', issues);
  const pubDate = readRequiredDate(source, 'pubDate', '发布日期', issues);
  const updatedDate = readOptionalDate(
    source,
    'updatedDate',
    '更新日期',
    issues,
  );
  const tags = readStringArray(source, 'tags', '标签', issues, true);
  const featured = readBoolean(source, 'featured', '是否精选', false, issues);
  const draft = readBoolean(source, 'draft', '是否为草稿', false, issues);
  const cover = readOptionalString(source, 'cover', '封面路径', issues);
  const slug = readOptionalString(source, 'slug', '自定义 slug', issues);

  checkLength(title, 'title', '文章标题', 2, 80, issues);
  checkLength(description, 'description', '文章摘要', 10, 240, issues);

  if (pubDate && updatedDate && updatedDate < pubDate) {
    issues.add('updatedDate', '更新日期不能早于发布日期');
  }

  if (tags.length < 1) {
    issues.add('tags', '至少需要填写 1 个标签');
  }

  if (tags.length > 5) {
    issues.add('tags', '最多允许填写 5 个标签');
  }

  tags.forEach((tag, index) => {
    checkLength(tag, `tags.${index}`, `第 ${index + 1} 个标签`, 1, 30, issues);
  });

  if (new Set(tags.map((tag) => tag.toLocaleLowerCase())).size !== tags.length) {
    issues.add('tags', '标签不能重复');
  }

  if (slug && !isValidSlug(slug)) {
    issues.add('slug', 'slug 只能包含小写英文字母、数字与连字符');
  }

  if (cover && !isAllowedPostCoverPath(cover)) {
    issues.add(
      'cover',
      '文章封面应位于 ../../assets/posts/ 并使用 PNG、JPEG、WebP、AVIF 或 GIF',
    );
  }

  issues.throwIfAny();

  return {
    ...(slug ? { slug } : {}),
    title,
    description,
    pubDate,
    ...(updatedDate ? { updatedDate } : {}),
    tags,
    featured,
    draft,
    ...(cover ? { cover } : {}),
  };
}

export function validateProjectData(input: unknown): ProjectData {
  const issues = new IssueCollector();
  const source = asRecord(input, '项目 frontmatter', issues);
  const title = readString(source, 'title', '项目名称', issues);
  const summary = readString(source, 'summary', '项目简介', issues);
  const typeValue = source.type;
  const type = PROJECT_TYPES.includes(typeValue as ProjectType)
    ? (typeValue as ProjectType)
    : 'product';
  const yearValue = source.year;
  const year =
    typeof yearValue === 'number'
      ? String(yearValue)
      : typeof yearValue === 'string'
        ? yearValue.trim()
        : '';
  const role = readString(source, 'role', '项目角色', issues);
  const statusValue = source.status;
  const status = PROJECT_STATUSES.includes(statusValue as ProjectStatus)
    ? (statusValue as ProjectStatus)
    : 'building';
  const stack = readStringArray(source, 'stack', '技术栈', issues, true);
  const featured = readBoolean(source, 'featured', '是否精选', false, issues);
  const accentValue = source.accent ?? 'blue';
  const accent = PROJECT_ACCENTS.includes(accentValue as ProjectAccent)
    ? (accentValue as ProjectAccent)
    : 'blue';
  const linkModeValue = source.linkMode ?? 'internal';
  const linkMode = PROJECT_LINK_MODES.includes(linkModeValue as ProjectLinkMode)
    ? (linkModeValue as ProjectLinkMode)
    : 'internal';
  const highlights = readStringArray(source, 'highlights', '项目亮点', issues);
  const updatedDate = readOptionalDate(
    source,
    'updatedDate',
    '更新日期',
    issues,
  );
  const draft = readBoolean(source, 'draft', '是否为草稿', false, issues);
  const cover = readOptionalString(source, 'cover', '封面路径', issues);
  const slug = readOptionalString(source, 'slug', '自定义 slug', issues);

  if (!PROJECT_TYPES.includes(typeValue as ProjectType)) {
    issues.add('type', '请选择有效的项目类型');
  }

  if (!/^\d{4}(?:[—–-]\d{4})?$/.test(year)) {
    issues.add('year', '年份格式应为 2026 或 2025—2026');
  }

  if (!PROJECT_STATUSES.includes(statusValue as ProjectStatus)) {
    issues.add('status', '请选择有效的项目状态');
  }

  if (!PROJECT_ACCENTS.includes(accentValue as ProjectAccent)) {
    issues.add('accent', '请选择有效的强调色');
  }

  if (!PROJECT_LINK_MODES.includes(linkModeValue as ProjectLinkMode)) {
    issues.add('linkMode', '请选择有效的链接模式');
  }

  checkLength(title, 'title', '项目名称', 1, 60, issues);
  checkLength(summary, 'summary', '项目简介', 10, 160, issues);
  checkLength(role, 'role', '项目角色', 1, 40, issues);

  if (stack.length < 1) {
    issues.add('stack', '至少需要填写 1 项技术栈');
  }

  if (stack.length > 8) {
    issues.add('stack', '最多允许 8 项技术栈');
  }

  stack.forEach((item, index) => {
    checkLength(item, `stack.${index}`, `第 ${index + 1} 项技术栈`, 1, 24, issues);
  });

  if (highlights.length > 4) {
    issues.add('highlights', '最多允许 4 条项目亮点');
  }

  highlights.forEach((item, index) => {
    checkLength(
      item,
      `highlights.${index}`,
      `第 ${index + 1} 条项目亮点`,
      1,
      80,
      issues,
    );
  });

  let order: number | undefined;

  if (source.order !== undefined && source.order !== null && source.order !== '') {
    if (
      typeof source.order !== 'number' ||
      !Number.isInteger(source.order) ||
      source.order < 0 ||
      source.order > 999
    ) {
      issues.add('order', '排序值必须是 0–999 之间的整数');
    } else {
      order = source.order;
    }
  }

  if (slug && !isValidSlug(slug)) {
    issues.add('slug', 'slug 只能包含小写英文字母、数字与连字符');
  }

  if (cover && !isAllowedProjectCoverPath(cover)) {
    issues.add(
      'cover',
      '项目封面应位于 ../../assets/projects/ 并使用 PNG、JPEG、WebP、AVIF 或 GIF',
    );
  }

  const links = validateProjectLinks(source.links, issues);

  if (linkMode === 'external' && !links?.primary) {
    issues.add('links.primary', '链接模式为 external 时必须填写主链接');
  }

  issues.throwIfAny();

  return {
    ...(slug ? { slug } : {}),
    title,
    summary,
    type,
    year,
    role,
    status,
    stack,
    ...(links && Object.keys(links).length > 0 ? { links } : {}),
    featured,
    ...(order !== undefined ? { order } : {}),
    accent,
    linkMode,
    highlights,
    ...(updatedDate ? { updatedDate } : {}),
    draft,
    ...(cover ? { cover } : {}),
  };
}

export function validateBookData(input: unknown): BookData {
  const issues = new IssueCollector();
  const source = asRecord(input, '书籍 frontmatter', issues);
  const title = readString(source, 'title', '书籍名称', issues);
  const author = readString(source, 'author', '作者', issues);
  const description = readString(source, 'description', '书籍简介', issues);
  const yearValue = source.year;
  const year =
    typeof yearValue === 'number'
      ? String(yearValue)
      : typeof yearValue === 'string'
        ? yearValue.trim()
        : '';
  const tags = readStringArray(source, 'tags', '书籍标签', issues);
  const pdf = readString(source, 'pdf', 'PDF 文件路径', issues);
  const featured = readBoolean(source, 'featured', '是否推荐', false, issues);
  const updatedDate = readOptionalDate(
    source,
    'updatedDate',
    '更新日期',
    issues,
  );
  const draft = readBoolean(source, 'draft', '是否为草稿', false, issues);
  const cover = readOptionalString(source, 'cover', '封面路径', issues);
  const slug = readOptionalString(source, 'slug', '自定义 slug', issues);

  checkLength(title, 'title', '书籍名称', 1, 80, issues);
  checkLength(author, 'author', '作者', 1, 60, issues);
  checkLength(description, 'description', '书籍简介', 10, 300, issues);

  if (!/^\d{4}$/.test(year)) {
    issues.add('year', '出版年份格式应为 4 位数字，例如 2026');
  }

  if (tags.length > 5) {
    issues.add('tags', '书籍标签最多允许 5 个');
  }

  tags.forEach((tag, index) => {
    checkLength(tag, `tags.${index}`, `第 ${index + 1} 个书籍标签`, 1, 30, issues);
  });

  if (
    new Set(tags.map((tag) => tag.toLocaleLowerCase())).size !== tags.length
  ) {
    issues.add('tags', '书籍标签不能重复');
  }

  if (!pdf) {
    issues.add('pdf', '请上传 PDF 文件');
  } else if (!isAllowedBookPdfPath(pdf)) {
    issues.add(
      'pdf',
      'PDF 文件路径必须位于 /files/books/，并使用小写英文、数字、连字符与 .pdf 后缀',
    );
  }

  let order: number | undefined;

  if (
    source.order !== undefined &&
    source.order !== null &&
    source.order !== ''
  ) {
    if (
      typeof source.order !== 'number' ||
      !Number.isInteger(source.order) ||
      source.order < 0 ||
      source.order > 999
    ) {
      issues.add('order', '排序值必须是 0–999 之间的整数');
    } else {
      order = source.order;
    }
  }

  if (slug && !isValidSlug(slug)) {
    issues.add('slug', 'slug 只能包含小写英文字母、数字与连字符');
  }

  if (cover && !isAllowedBookCoverPath(cover)) {
    issues.add(
      'cover',
      '书籍封面应位于 ../../assets/books/ 并使用 PNG、JPEG、WebP、AVIF 或 GIF',
    );
  }

  issues.throwIfAny();

  return {
    ...(slug ? { slug } : {}),
    title,
    author,
    description,
    year,
    tags,
    pdf,
    featured,
    ...(order !== undefined ? { order } : {}),
    ...(updatedDate ? { updatedDate } : {}),
    draft,
    ...(cover ? { cover } : {}),
  };
}

function validateProjectLinks(
  value: unknown,
  issues: IssueCollector,
): ProjectLinks | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'object' || Array.isArray(value)) {
    issues.add('links', '项目链接必须是一个对象');
    return undefined;
  }

  const source = value as Record<string, unknown>;
  const links: ProjectLinks = {};

  for (const key of ['primary', 'demo', 'repo', 'article'] as const) {
    const raw = source[key];

    if (raw === undefined || raw === null || raw === '') {
      continue;
    }

    if (typeof raw !== 'string') {
      issues.add(`links.${key}`, `${key} 链接必须是文本`);
      continue;
    }

    const trimmed = raw.trim();

    if (!trimmed) {
      continue;
    }

    if (trimmed.length > 500 || !isSafeHttpUrl(trimmed)) {
      issues.add(`links.${key}`, `${key} 链接必须是有效的 http(s) 地址`);
      continue;
    }

    links[key] = trimmed;
  }

  return Object.keys(links).length > 0 ? links : undefined;
}

export interface ConnectionInput {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export function validateConnectionInput(input: {
  token: string;
  repo: string;
  branch?: string;
}): ConnectionInput {
  const issues = new IssueCollector();
  const token = input.token.trim();
  const repository = input.repo.trim();
  const branch = (input.branch ?? '').trim();

  if (!token.startsWith('github_pat_') || token.length < 20) {
    issues.add(
      'token',
      '请输入 Fine-grained personal access token（以 github_pat_ 开头）',
    );
  } else if (/\s/.test(token)) {
    issues.add('token', '令牌中不能包含空格或换行');
  }

  const repositoryMatch =
    /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/.exec(
      repository,
    );

  let owner = '';
  let repo = '';

  if (!repositoryMatch) {
    issues.add('repo', '仓库格式应为 owner/repository，例如 wangpeng822/personal-blog');
  } else {
    owner = repositoryMatch[1];
    repo = repositoryMatch[2];
  }

  if (
    branch &&
    (branch.length > 200 ||
      /[\s~^:?*\[\]\\]/.test(branch) ||
      branch.startsWith('/') ||
      branch.endsWith('/') ||
      branch.startsWith('.') ||
      branch.endsWith('.') ||
      branch.includes('..') ||
      branch.includes('//') ||
      branch.includes('@{') ||
      branch === '@')
  ) {
    issues.add('branch', '分支名称格式不正确');
  }

  issues.throwIfAny();
  return { token, owner, repo, branch };
}

export function suggestAsciiSlug(
  title: string,
  prefix: 'post' | 'project' | 'book',
  date: string,
): string {
  const ascii = String(title)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
    .slice(0, 60)
    .replace(/-+$/g, '');

  if (ascii) {
    return ascii;
  }

  const compactDate = date.replaceAll('-', '');
  return `${prefix}-${compactDate}`;
}

export function parseListInput(value: string): string[] {
  return value
    .split(/[\n,，]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
