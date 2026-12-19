import {
  isAllowedBookPdfWritePath,
  isAllowedWritePath,
  isManagedTextPath,
  PROFILE_PATH,
  ABOUT_PATH,
} from './paths';
import { ValidationError } from './validation';
import type {
  CommitChange,
  CommitResult,
  LoadedTextFile,
  RepositoryConnection,
} from './types';

const DEFAULT_API_BASE = 'https://api.github.com';
const API_VERSION = '2022-11-28';
const MAX_REF_UPDATE_ATTEMPTS = 2;
const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export type GitHubErrorCode =
  | 'AUTH'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMIT'
  | 'NETWORK'
  | 'VALIDATION'
  | 'UNKNOWN';

export type GitHubRequestContext =
  | 'user'
  | 'repo'
  | 'ref'
  | 'commit'
  | 'tree'
  | 'blob'
  | 'write'
  | 'update-ref';

export class GitHubError extends Error {
  readonly code: GitHubErrorCode;
  readonly status: number;

  constructor(code: GitHubErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'GitHubError';
    this.code = code;
    this.status = status;
  }
}

export function mapGitHubFailure(
  status: number,
  context: GitHubRequestContext,
  rateLimited = false,
): GitHubError {
  if (status === 401) {
    return new GitHubError(
      'AUTH',
      '令牌无效或已过期（401），请重新生成 Fine-grained token。',
      status,
    );
  }

  if (status === 429 || (status === 403 && rateLimited)) {
    return new GitHubError(
      'RATE_LIMIT',
      'GitHub API 请求过于频繁或已达到限流阈值，请稍后再试。',
      status,
    );
  }

  if (status === 403) {
    return new GitHubError(
      'FORBIDDEN',
      context === 'write' || context === 'update-ref'
        ? '令牌没有目标仓库的 Contents 写入权限，或当前分支禁止直接更新（403）。'
        : '令牌没有访问目标仓库的权限（403），请检查仓库范围与 Contents 权限。',
      status,
    );
  }

  if (status === 404) {
    if (context === 'repo') {
      return new GitHubError(
        'NOT_FOUND',
        '找不到该仓库，或令牌未被授予这个仓库的访问权限（404）。',
        status,
      );
    }

    if (context === 'ref') {
      return new GitHubError(
        'NOT_FOUND',
        '找不到指定分支，请确认代码已推送到该分支（404）。',
        status,
      );
    }

    if (context === 'blob') {
      return new GitHubError(
        'NOT_FOUND',
        '仓库中的内容文件不存在，或令牌没有读取权限（404）。',
        status,
      );
    }

    return new GitHubError(
      'NOT_FOUND',
      'GitHub 找不到请求的资源（404），请确认仓库、分支和内容文件完整。',
      status,
    );
  }

  if (status === 422) {
    return new GitHubError(
      'CONFLICT',
      context === 'write' || context === 'update-ref'
        ? 'GitHub 拒绝了此次写入（422）。分支可能刚被其他更新占用，请刷新最新内容后重试。'
        : 'GitHub 无法处理该请求（422），请检查仓库状态后重试。',
      status,
    );
  }

  return new GitHubError(
    'UNKNOWN',
    `GitHub 请求失败（${status}），请稍后重试。`,
    status,
  );
}

function encodeBase64(bytes: Uint8Array): string {
  let output = '';

  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    const combined =
      (first << 16) | ((second ?? 0) << 8) | (third ?? 0);

    output += BASE64_ALPHABET[(combined >> 18) & 63];
    output += BASE64_ALPHABET[(combined >> 12) & 63];
    output +=
      second === undefined
        ? '='
        : BASE64_ALPHABET[(combined >> 6) & 63];
    output +=
      third === undefined ? '=' : BASE64_ALPHABET[combined & 63];
  }

  return output;
}

export function encodeUtf8Base64(value: string): string {
  return encodeBase64(new TextEncoder().encode(value));
}

export function encodeBytesBase64(value: Uint8Array): string {
  return encodeBase64(value);
}

interface GitRefResponse {
  object: {
    sha: string;
    type: string;
  };
}

interface GitCommitResponse {
  sha?: string;
  tree: {
    sha: string;
  };
}

interface GitTreeEntryResponse {
  path: string;
  mode: string;
  type: string;
  sha: string;
}

interface GitTreeResponse {
  sha: string;
  tree: GitTreeEntryResponse[];
  truncated?: boolean;
}

interface BlobResponse {
  sha: string;
}

interface RepoResponse {
  default_branch: string;
  html_url: string;
  archived?: boolean;
  permissions?: {
    admin?: boolean;
    maintain?: boolean;
    push?: boolean;
    triage?: boolean;
    pull?: boolean;
  };
}

interface UserResponse {
  login: string;
}

interface Snapshot {
  owner: string;
  repo: string;
  branch: string;
  headSha: string;
  treeSha: string;
  blobs: Map<string, GitTreeEntryResponse>;
  defaultBranch: string;
  viewerLogin: string;
  htmlUrl: string;
}

interface ReadHeadResult {
  headSha: string;
  treeSha: string;
  blobs: Map<string, GitTreeEntryResponse>;
}

export interface GitHubClientOptions {
  fetchImpl?: typeof fetch;
  apiBase?: string;
}

export class GitHubClient {
  readonly #token: string;
  readonly #owner: string;
  readonly #repo: string;
  readonly #requestedBranch: string;
  readonly #fetch: typeof fetch;
  readonly #apiBase: string;
  #snapshot: Snapshot | null = null;
  #textFiles = new Map<string, LoadedTextFile>();

  constructor(
    credentials: {
      token: string;
      owner: string;
      repo: string;
      branch?: string;
    },
    options: GitHubClientOptions = {},
  ) {
    const token = credentials.token.trim();

    if (!token.startsWith('github_pat_') || token.length < 20) {
      throw new GitHubError(
        'VALIDATION',
        '请使用以 github_pat_ 开头的 Fine-grained personal access token。',
      );
    }

    if (!credentials.owner || !credentials.repo) {
      throw new GitHubError('VALIDATION', '仓库所有者与仓库名不能为空。');
    }

    this.#token = token;
    this.#owner = credentials.owner;
    this.#repo = credentials.repo;
    this.#requestedBranch = credentials.branch?.trim() ?? '';
    this.#fetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.#apiBase = (options.apiBase ?? DEFAULT_API_BASE).replace(/\/+$/, '');
  }

  get connected(): boolean {
    return this.#snapshot !== null;
  }

  getBlobSha(path: string): string | null {
    return this.#snapshot?.blobs.get(path)?.sha ?? null;
  }

  async connect(): Promise<RepositoryConnection> {
    const user = await this.#requestJson<UserResponse>(
      '/user',
      { method: 'GET' },
      'user',
    );

    const repo = await this.#requestJson<RepoResponse>(
      this.#repoPath(),
      { method: 'GET' },
      'repo',
    );

    if (repo.archived) {
      throw new GitHubError(
        'FORBIDDEN',
        '目标仓库已归档，只能读取，无法通过后台提交更新。',
      );
    }

    if (repo.permissions && repo.permissions.push !== true) {
      throw new GitHubError(
        'FORBIDDEN',
        '当前令牌对目标仓库没有写入权限。请为 Contents 授予 Read and write。',
      );
    }

    const branch = this.#requestedBranch || repo.default_branch;
    assertBranchName(branch);
    const head = await this.#readHead(branch);
    if (
      !head.blobs.has(PROFILE_PATH) ||
      !head.blobs.has(ABOUT_PATH)
    ) {
      throw new GitHubError(
        'NOT_FOUND',
        '仓库缺少 src/data/profile.json 或 src/content/about/about.mdx。请先把当前版本的完整站点代码推送到该分支。',
      );
    }

    const textFiles = await this.#loadTextFiles(head.blobs);
    const snapshot: Snapshot = {
      owner: this.#owner,
      repo: this.#repo,
      branch,
      headSha: head.headSha,
      treeSha: head.treeSha,
      blobs: head.blobs,
      defaultBranch: repo.default_branch,
      viewerLogin: user.login,
      htmlUrl: repo.html_url,
    };

    this.#snapshot = snapshot;
    this.#textFiles = textFiles;

    return {
      owner: snapshot.owner,
      repo: snapshot.repo,
      branch: snapshot.branch,
      defaultBranch: snapshot.defaultBranch,
      viewerLogin: snapshot.viewerLogin,
      headSha: snapshot.headSha,
      treeSha: snapshot.treeSha,
      htmlUrl: snapshot.htmlUrl,
      files: new Map(this.#textFiles),
    };
  }

  async commit(
    changes: CommitChange[],
    message: string,
  ): Promise<CommitResult> {
    const snapshot = this.#snapshot;

    if (!snapshot) {
      throw new GitHubError('VALIDATION', '请先连接 GitHub 仓库。');
    }

    const normalizedMessage = message.trim().replace(/\s+/g, ' ');

    if (!normalizedMessage || normalizedMessage.length > 200) {
      throw new GitHubError(
        'VALIDATION',
        '提交说明不能为空，且不能超过 200 个字符。',
      );
    }

    if (changes.length === 0) {
      throw new GitHubError('VALIDATION', '没有需要提交的修改。');
    }

    const changePaths = new Set<string>();

    for (const change of changes) {
      if (!isAllowedWritePath(change.path)) {
        throw new GitHubError(
          'VALIDATION',
          `不允许写入或删除受保护路径：${change.path}`,
        );
      }

      if (changePaths.has(change.path)) {
        throw new GitHubError(
          'VALIDATION',
          `同一次提交中不能重复修改同一个文件：${change.path}`,
        );
      }

      changePaths.add(change.path);

      if (change.action === 'delete') {
        if (!change.expectedSha) {
          throw new GitHubError('VALIDATION', '删除文件时必须提供原始 blob SHA。');
        }

        continue;
      }

      if (isManagedTextPath(change.path)) {
        if (typeof change.content !== 'string') {
          throw new GitHubError(
            'VALIDATION',
            `文本文件只能写入文本内容：${change.path}`,
          );
        }
      } else if (!(change.content instanceof Uint8Array)) {
        const label = isAllowedBookPdfWritePath(change.path)
          ? 'PDF 文件'
          : '图片文件';
        throw new GitHubError(
          'VALIDATION',
          `${label}只能写入二进制内容：${change.path}`,
        );
      }
    }

    let latest = await this.#readHead(snapshot.branch);
    assertChangesMatchHead(latest.blobs, changes);

    const treeEntries: Array<{
      path: string;
      mode: '100644';
      type: 'blob';
      sha: string | null;
    }> = [];
    const writtenShas = new Map<string, string>();

    for (const change of changes) {
      if (change.action === 'delete') {
        treeEntries.push({
          path: change.path,
          mode: '100644',
          type: 'blob',
          sha: null,
        });
        continue;
      }

      const encoded =
        typeof change.content === 'string'
          ? encodeUtf8Base64(change.content)
          : encodeBase64(change.content);
      const blob = await this.#requestJson<BlobResponse>(
        `${this.#repoPath()}/git/blobs`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: encoded,
            encoding: 'base64',
          }),
        },
        'write',
      );

      writtenShas.set(change.path, blob.sha);
      treeEntries.push({
        path: change.path,
        mode: '100644',
        type: 'blob',
        sha: blob.sha,
      });
    }

    let published: { commit: GitCommitResponse; tree: GitTreeResponse } | null =
      null;

    for (let attempt = 1; attempt <= MAX_REF_UPDATE_ATTEMPTS; attempt += 1) {
      if (attempt > 1) {
        latest = await this.#readHead(snapshot.branch);
        assertChangesMatchHead(latest.blobs, changes);
      }

      const tree = await this.#requestJson<GitTreeResponse>(
        `${this.#repoPath()}/git/trees`,
        {
          method: 'POST',
          body: JSON.stringify({
            base_tree: latest.treeSha,
            tree: treeEntries,
          }),
        },
        'write',
      );

      const commit = await this.#requestJson<GitCommitResponse>(
        `${this.#repoPath()}/git/commits`,
        {
          method: 'POST',
          body: JSON.stringify({
            message: normalizedMessage,
            tree: tree.sha,
            parents: [latest.headSha],
          }),
        },
        'write',
      );

      if (!commit.sha) {
        throw new GitHubError(
          'UNKNOWN',
          'GitHub 没有返回新的提交 SHA，无法确认提交结果。',
        );
      }

      try {
        await this.#requestJson<GitRefResponse>(
          `${this.#repoPath()}/git/refs/heads/${this.#encodeBranch(snapshot.branch)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              sha: commit.sha,
              force: false,
            }),
          },
          'update-ref',
        );
        published = { commit, tree };
        break;
      } catch (error) {
        const retryable =
          error instanceof GitHubError &&
          error.code === 'CONFLICT' &&
          error.status === 422 &&
          attempt < MAX_REF_UPDATE_ATTEMPTS;

        if (!retryable) {
          throw error;
        }
      }
    }

    if (!published) {
      throw new GitHubError(
        'CONFLICT',
        'GitHub 拒绝了此次写入（422）。分支可能刚被其他更新占用，请刷新最新内容后重试。',
        422,
      );
    }

    const { commit, tree } = published;
    const commitSha = commit.sha;

    if (!commitSha) {
      throw new GitHubError(
        'UNKNOWN',
        'GitHub 没有返回新的提交 SHA，无法确认提交结果。',
      );
    }

    const refreshedUnrelated = new Map<string, LoadedTextFile>();
    const latestManagedPaths = new Set<string>();

    for (const [path, entry] of latest.blobs) {
      if (!isManagedTextPath(path)) {
        continue;
      }

      latestManagedPaths.add(path);

      if (changePaths.has(path)) {
        continue;
      }

      const previousEntry = snapshot.blobs.get(path);

      if (
        previousEntry?.sha === entry.sha &&
        this.#textFiles.has(path)
      ) {
        continue;
      }

      const content = await this.#readTextBlob(entry.sha);
      refreshedUnrelated.set(path, {
        path,
        sha: entry.sha,
        content,
      });
    }

    const nextBlobs = new Map(latest.blobs);
    const nextTextFiles = new Map(this.#textFiles);

    for (const path of this.#textFiles.keys()) {
      if (!latestManagedPaths.has(path) && !changePaths.has(path)) {
        nextTextFiles.delete(path);
      }
    }

    for (const [path, file] of refreshedUnrelated) {
      nextTextFiles.set(path, file);
    }

    for (const change of changes) {
      if (change.action === 'delete') {
        nextBlobs.delete(change.path);
        nextTextFiles.delete(change.path);
        continue;
      }

      const sha = writtenShas.get(change.path);

      if (!sha) {
        throw new GitHubError(
          'UNKNOWN',
          `缺少新文件 SHA：${change.path}`,
        );
      }

      nextBlobs.set(change.path, {
        path: change.path,
        mode: '100644',
        type: 'blob',
        sha,
      });

      if (typeof change.content === 'string') {
        nextTextFiles.set(change.path, {
          path: change.path,
          sha,
          content: change.content,
        });
      }
    }

    this.#snapshot = {
      ...snapshot,
      headSha: commitSha,
      treeSha: tree.sha,
      blobs: nextBlobs,
    };
    this.#textFiles = nextTextFiles;

    return {
      commitSha,
      commitUrl: `https://github.com/${snapshot.owner}/${snapshot.repo}/commit/${commitSha}`,
      actionsUrl: `https://github.com/${snapshot.owner}/${snapshot.repo}/actions`,
      files: new Map(this.#textFiles),
    };
  }

  async #readHead(branch: string): Promise<ReadHeadResult> {
    const ref = await this.#requestJson<GitRefResponse>(
      `${this.#repoPath()}/git/ref/heads/${this.#encodeBranch(branch)}`,
      { method: 'GET' },
      'ref',
    );

    if (!ref.object.sha || ref.object.type !== 'commit') {
      throw new GitHubError(
        'UNKNOWN',
        'GitHub 返回的分支引用不是有效的提交。',
      );
    }

    const commit = await this.#requestJson<GitCommitResponse>(
      `${this.#repoPath()}/git/commits/${encodeURIComponent(ref.object.sha)}`,
      { method: 'GET' },
      'commit',
    );
    const tree = await this.#requestJson<GitTreeResponse>(
      `${this.#repoPath()}/git/trees/${encodeURIComponent(commit.tree.sha)}?recursive=1`,
      { method: 'GET' },
      'tree',
    );

    if (tree.truncated) {
      throw new GitHubError(
        'VALIDATION',
        '仓库文件树过大，GitHub 返回了截断结果。为避免覆盖未知文件，后台已停止操作。',
      );
    }

    const blobs = new Map<string, GitTreeEntryResponse>();

    for (const entry of tree.tree) {
      if (entry.type === 'blob') {
        blobs.set(entry.path, entry);
      }
    }

    return {
      headSha: ref.object.sha,
      treeSha: commit.tree.sha,
      blobs,
    };
  }

  async #loadTextFiles(
    blobs: Map<string, GitTreeEntryResponse>,
  ): Promise<Map<string, LoadedTextFile>> {
    const managedEntries = [...blobs.values()]
      .filter((entry) => isManagedTextPath(entry.path))
      .sort((left, right) => left.path.localeCompare(right.path));
    const files = await Promise.all(
      managedEntries.map(async (entry) => ({
        path: entry.path,
        sha: entry.sha,
        content: await this.#readTextBlob(entry.sha),
      })),
    );

    return new Map(files.map((file) => [file.path, file]));
  }

  async #readTextBlob(sha: string): Promise<string> {
    const url = `${this.#apiBase}${this.#repoPath()}/git/blobs/${encodeURIComponent(sha)}`;
    let response: Response;

    try {
      response = await this.#fetch(url, {
        method: 'GET',
        cache: 'no-store',
        headers: this.#headers('application/vnd.github.raw+json'),
      });
    } catch {
      throw new GitHubError(
        'NETWORK',
        '无法连接 GitHub，请检查网络后重试。',
      );
    }

    if (!response.ok) {
      throw mapGitHubFailure(response.status, 'blob', isRateLimited(response));
    }

    return response.text();
  }

  async #requestJson<T>(
    path: string,
    init: RequestInit,
    context: GitHubRequestContext,
  ): Promise<T> {
    const headers = this.#headers('application/vnd.github+json');
    const initHeaders = new Headers(init.headers);

    for (const [key, value] of initHeaders.entries()) {
      headers.set(key, value);
    }

    if (init.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }

    let response: Response;

    try {
      response = await this.#fetch(`${this.#apiBase}${path}`, {
        ...init,
        cache: 'no-store',
        headers,
      });
    } catch {
      throw new GitHubError(
        'NETWORK',
        '无法连接 GitHub，请检查网络后重试。',
      );
    }

    const responseText = await response.text();

    if (!response.ok) {
      throw mapGitHubFailure(
        response.status,
        context,
        isRateLimited(response, responseText),
      );
    }

    if (response.status === 204 || !responseText) {
      return undefined as T;
    }

    try {
      return JSON.parse(responseText) as T;
    } catch {
      throw new GitHubError(
        'UNKNOWN',
        'GitHub 返回了无法识别的响应，请稍后重试。',
      );
    }
  }

  #headers(accept: string): Headers {
    return new Headers({
      Authorization: `Bearer ${this.#token}`,
      Accept: accept,
      'X-GitHub-Api-Version': API_VERSION,
    });
  }

  #repoPath(): string {
    return `/repos/${encodeURIComponent(this.#owner)}/${encodeURIComponent(this.#repo)}`;
  }

  #encodeBranch(branch: string): string {
    assertBranchName(branch);
    return branch
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
  }
}

function conflictError(path: string): GitHubError {
  return new GitHubError(
    'CONFLICT',
    `文件已在其他位置更新：${path}。请刷新最新内容后重试。`,
  );
}

function assertChangesMatchHead(
  blobs: Map<string, GitTreeEntryResponse>,
  changes: readonly CommitChange[],
): void {
  for (const change of changes) {
    const current = blobs.get(change.path);

    if (change.action === 'delete') {
      if (!current || current.sha !== change.expectedSha) {
        throw conflictError(change.path);
      }

      continue;
    }

    if (change.expectedSha === null) {
      if (current) {
        throw conflictError(change.path);
      }
    } else if (!current || current.sha !== change.expectedSha) {
      throw conflictError(change.path);
    }
  }
}

function assertBranchName(branch: string): void {
  if (
    !branch ||
    branch.length > 200 ||
    /[\s~^:?*\[\]\\]/.test(branch) ||
    branch.startsWith('/') ||
    branch.endsWith('/') ||
    branch.startsWith('.') ||
    branch.endsWith('.') ||
    branch.includes('..') ||
    branch.includes('//') ||
    branch.includes('@{') ||
    branch === '@'
  ) {
    throw new GitHubError('VALIDATION', '分支名称格式不正确。');
  }
}

function isRateLimited(response: Response, body = ''): boolean {
  return (
    response.status === 429 ||
    response.headers.get('x-ratelimit-remaining') === '0' ||
    /rate limit/i.test(body)
  );
}

export function getErrorMessage(error: unknown): string {
  if (
    error instanceof GitHubError ||
    error instanceof ValidationError ||
    error instanceof Error
  ) {
    return error.message;
  }

  return '操作失败，请稍后重试。';
}
