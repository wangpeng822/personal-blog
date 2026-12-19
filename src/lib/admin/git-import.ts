import type {
  ProjectAccent,
  ProjectData,
  ProjectLinks,
} from './types';

const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

interface GitHubRepositoryResponse {
  name?: unknown;
  full_name?: unknown;
  description?: unknown;
  language?: unknown;
  topics?: unknown;
  html_url?: unknown;
  homepage?: unknown;
  created_at?: unknown;
  pushed_at?: unknown;
  archived?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  license?: {
    spdx_id?: unknown;
  } | null;
}

export interface ParsedGitHubRepository {
  owner: string;
  repo: string;
  canonicalUrl: string;
  apiPath: string;
}

export interface ImportedProject {
  data: ProjectData;
  body: string;
  sourceUrl: string;
}

export interface GitHubProjectImportOptions {
  autoSync?: boolean;
}

export class GitImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitImportError';
  }
}

function cleanRepositoryName(value: string): string {
  return value.replace(/\.git$/i, '');
}

function makeParsedRepository(
  owner: string,
  repo: string,
): ParsedGitHubRepository {
  const cleanRepo = cleanRepositoryName(repo);

  if (
    !GITHUB_OWNER_PATTERN.test(owner) ||
    !GITHUB_REPO_PATTERN.test(cleanRepo) ||
    cleanRepo === '.' ||
    cleanRepo === '..'
  ) {
    throw new GitImportError(
      'GitHub 链接格式不正确，应为 https://github.com/owner/repository',
    );
  }

  return {
    owner,
    repo: cleanRepo,
    canonicalUrl: `https://github.com/${owner}/${cleanRepo}`,
    apiPath: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(cleanRepo)}`,
  };
}

export function parseGitHubRepositoryUrl(
  input: string,
): ParsedGitHubRepository {
  const value = input.trim();

  if (!value) {
    throw new GitImportError('请粘贴 GitHub 仓库链接');
  }

  const sshMatch = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(
    value,
  );

  if (sshMatch) {
    return makeParsedRepository(sshMatch[1] ?? '', sshMatch[2] ?? '');
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new GitImportError(
      'GitHub 链接格式不正确，应为 https://github.com/owner/repository',
    );
  }

  if (
    !['https:', 'http:'].includes(url.protocol) ||
    !['github.com', 'www.github.com'].includes(url.hostname.toLocaleLowerCase()) ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new GitImportError(
      '目前只支持公开的 GitHub 仓库链接（github.com）',
    );
  }

  const segments = url.pathname.split('/').filter(Boolean);

  if (segments.length < 2) {
    throw new GitImportError(
      'GitHub 链接需要包含 owner 和 repository 两部分',
    );
  }

  return makeParsedRepository(
    decodeURIComponent(segments[0] ?? ''),
    decodeURIComponent(segments[1] ?? ''),
  );
}

function textValue(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  return Array.from(trimmed).slice(0, maxLength).join('');
}

function truncateText(value: string, maxLength: number): string {
  const characters = Array.from(value.trim());

  if (characters.length <= maxLength) {
    return characters.join('');
  }

  return `${characters.slice(0, Math.max(1, maxLength - 1)).join('')}…`;
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }

  try {
    const url = new URL(value.trim());

    if (
      !['https:', 'http:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return undefined;
    }

    return url.toString();
  } catch {
    return undefined;
  }
}

function dateParts(value: unknown): { year: string; date: string } | null {
  if (typeof value !== 'string') {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const iso = date.toISOString();
  return { year: iso.slice(0, 4), date: iso.slice(0, 10) };
}

function chooseAccent(language: string): ProjectAccent {
  const normalized = language.toLocaleLowerCase();

  if (normalized === 'rust') {
    return 'lavender';
  }

  if (normalized === 'go') {
    return 'lime';
  }

  if (['java', 'kotlin', 'scala'].includes(normalized)) {
    return 'coral';
  }

  if (['c', 'c++', 'c#', 'swift', 'shell'].includes(normalized)) {
    return 'ink';
  }

  return 'blue';
}

function integerValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

export function mapGitHubRepositoryToProject(
  input: GitHubRepositoryResponse,
  options: GitHubProjectImportOptions = {},
): ImportedProject {
  const fullName = textValue(input.full_name, 120);
  const name = textValue(input.name, 60) || fullName.split('/').pop() || '未命名项目';
  const language = textValue(input.language, 30);
  const description = textValue(input.description, 500);
  const fallbackSummary = `${name} 是一个基于 ${language || '开源技术'} 构建的公开项目。`;
  const summary = truncateText(
    description.length >= 10 ? description : fallbackSummary,
    160,
  );
  const canonical =
    safeHttpUrl(input.html_url) ??
    (fullName.includes('/') ? `https://github.com/${fullName}` : '');
  const homepage = safeHttpUrl(input.homepage);
  const created = dateParts(input.created_at);
  const pushed = dateParts(input.pushed_at);
  const year =
    created && pushed && created.year !== pushed.year
      ? `${created.year}—${pushed.year}`
      : created?.year ?? pushed?.year ?? String(new Date().getFullYear());
  const topics = Array.isArray(input.topics)
    ? input.topics
        .filter((topic): topic is string => typeof topic === 'string')
        .map((topic) => truncateText(topic.trim(), 24))
        .filter(Boolean)
    : [];
  const stack: string[] = [];
  const seenStack = new Set<string>();

  for (const item of [language, ...topics]) {
    const normalized = item.toLocaleLowerCase();

    if (item && !seenStack.has(normalized) && stack.length < 8) {
      seenStack.add(normalized);
      stack.push(item);
    }
  }

  if (stack.length === 0) {
    stack.push('开源项目', 'GitHub');
  }

  const stars = integerValue(input.stargazers_count);
  const forks = integerValue(input.forks_count);
  const license =
    input.license && typeof input.license.spdx_id === 'string'
      ? textValue(input.license.spdx_id, 30)
      : '';
  const highlights: string[] = [];

  if (language) {
    highlights.push(`主语言：${language}`);
  }

  if (stars > 0 || forks > 0) {
    highlights.push(`⭐ GitHub 社区：${stars} Stars · ${forks} Forks`);
  }

  if (license && license !== 'NOASSERTION') {
    highlights.push(`📄 开源协议：${license}`);
  }

  if (homepage) {
    highlights.push(`🔗 项目主页：${truncateText(homepage, 64)}`);
  }

  if (highlights.length === 0) {
    highlights.push(
      options.autoSync
        ? '✨ 数据来自 GitHub 公共仓库，每日自动同步。'
        : '✨ 从 GitHub 导入，可继续补充项目亮点。',
    );
  }

  const links: ProjectLinks = {};

  if (canonical) {
    links.repo = canonical;
  }

  if (homepage) {
    links.demo = homepage;
  }

  const data: ProjectData = {
    title: name,
    summary,
    type: 'open-source',
    year,
    role: '维护者',
    status: input.archived === true ? 'archived' : 'live',
    stack,
    ...(Object.keys(links).length > 0 ? { links } : {}),
    featured: false,
    accent: chooseAccent(language),
    linkMode: 'internal',
    highlights: highlights.slice(0, 4),
    ...(pushed ? { updatedDate: pushed.date } : {}),
    draft: options.autoSync ? false : true,
  };

  const body = [
    '## 项目概览',
    '',
    description || summary,
    '',
    options.autoSync
      ? `> 此条目由 GitHub 仓库${fullName ? ` \`${fullName}\`` : ''}自动同步。仓库信息每日更新，在后台手动修改的字段会被保留。`
      : `> 此条目由 GitHub 仓库${fullName ? ` \`${fullName}\`` : ''}自动导入。请补充项目背景、你的职责、核心设计与成果，再取消草稿发布。`,
    '',
    '## 技术栈',
    '',
    ...stack.map((item) => `- ${item}`),
    '',
    '## 仓库信息',
    '',
    ...(language ? [`- 主语言：${language}`] : []),
    ...(license && license !== 'NOASSERTION' ? [`- 开源协议：${license}`] : []),
    `- GitHub Stars：${stars}`,
    `- GitHub Forks：${forks}`,
    ...(canonical ? [`- 仓库地址：${canonical}`] : []),
    '',
  ].join('\n');

  return {
    data,
    body,
    sourceUrl: canonical,
  };
}

export async function fetchGitHubProjectDetails(
  repositoryUrl: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<ImportedProject> {
  const parsed = parseGitHubRepositoryUrl(repositoryUrl);
  let response: Response;

  try {
    response = await fetchImpl(`https://api.github.com${parsed.apiPath}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
  } catch {
    throw new GitImportError('无法连接 GitHub，请检查网络后重试');
  }

  if (response.status === 404) {
    throw new GitImportError(
      '未找到这个公开仓库；私有仓库暂不支持自动读取，请手动填写项目信息',
    );
  }

  if (response.status === 403 || response.status === 429) {
    throw new GitImportError('GitHub 公共 API 已达请求限制，请稍后再试');
  }

  if (!response.ok) {
    throw new GitImportError(`读取 GitHub 项目失败（${response.status}）`);
  }

  let payload: GitHubRepositoryResponse;

  try {
    payload = (await response.json()) as GitHubRepositoryResponse;
  } catch {
    throw new GitImportError('GitHub 返回了无法识别的项目数据');
  }

  return mapGitHubRepositoryToProject(payload);
}
