import { describe, expect, it } from 'vitest';
import {
  GitHubClient,
  GitHubError,
  encodeBytesBase64,
  encodeUtf8Base64,
  mapGitHubFailure,
} from './github';
import {
  ABOUT_PATH,
  BOOKS_DIRECTORY,
  POSTS_DIRECTORY,
  PROFILE_PATH,
  PROJECTS_DIRECTORY,
} from './paths';

const TEST_TOKEN = [
  'github',
  'pat',
  'test',
  'only',
  'unit',
  'test',
  '0000000000000000',
].join('_');
const OWNER = 'wangpeng822';
const REPO = 'personal-blog';
const REPO_PATH = `/repos/${OWNER}/${REPO}`;

interface MockCall {
  method: string;
  path: string;
  headers: Headers;
  cache: string | undefined;
  bodyText: string;
  body: Record<string, unknown> | null;
}

interface MockFile {
  sha: string;
  content: Uint8Array;
}

interface MockGitHubOptions {
  files: Record<string, string | Uint8Array>;
  userStatus?: number;
  patchConflicts?: number;
  patchConflictChangesFile?: boolean;
}

function toBytes(value: string | Uint8Array): Uint8Array {
  return typeof value === 'string' ? new TextEncoder().encode(value) : value;
}

function jsonResponse(
  value: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
  });
}

function createMockGitHub(options: MockGitHubOptions) {
  let headSha = 'head-1';
  let treeSha = 'tree-1';
  let counter = 0;
  let patchConflicts = options.patchConflicts ?? 0;
  const calls: MockCall[] = [];
  const files = new Map<string, MockFile>();
  const blobContents = new Map<string, Uint8Array>();
  let pendingTree: Array<{
    path: string;
    mode: string;
    type: string;
    sha: string | null;
  }> = [];
  let pendingCommit: { tree: string; parents: string[]; message: string } | null =
    null;

  for (const [path, content] of Object.entries(options.files)) {
    const sha = `sha-${path}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const bytes = toBytes(content);
    files.set(path, { sha, content: bytes });
    blobContents.set(sha, bytes);
  }

  const setFile = (path: string, content: string | Uint8Array, sha?: string) => {
    counter += 1;
    const nextSha = sha ?? `external-${counter}`;
    const bytes = toBytes(content);
    files.set(path, { sha: nextSha, content: bytes });
    blobContents.set(nextSha, bytes);
    headSha = `external-head-${counter}`;
    treeSha = `external-tree-${counter}`;
    return nextSha;
  };

  const deleteFile = (path: string) => {
    counter += 1;
    files.delete(path);
    headSha = `external-head-${counter}`;
    treeSha = `external-tree-${counter}`;
  };

  const fetchImpl = async (
    input: string | URL | Request,
    init: RequestInit = {},
  ): Promise<Response> => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url,
    );
    const method = (init.method ?? 'GET').toUpperCase();
    const bodyText = typeof init.body === 'string' ? init.body : '';
    const body = bodyText
      ? (JSON.parse(bodyText) as Record<string, unknown>)
      : null;
    const headers = new Headers(init.headers);
    calls.push({
      method,
      path: url.pathname,
      headers,
      cache: init.cache,
      bodyText,
      body,
    });

    if (url.pathname === '/user') {
      if (options.userStatus) {
        return jsonResponse({ message: 'Bad credentials' }, options.userStatus);
      }

      return jsonResponse({ login: 'wangpeng822' });
    }

    if (method === 'GET' && url.pathname === REPO_PATH) {
      return jsonResponse({
        default_branch: 'main',
        html_url: `https://github.com/${OWNER}/${REPO}`,
        archived: false,
        permissions: { push: true },
      });
    }

    if (method === 'GET' && url.pathname === `${REPO_PATH}/git/ref/heads/main`) {
      return jsonResponse({
        object: { sha: headSha, type: 'commit' },
      });
    }

    if (
      method === 'GET' &&
      url.pathname.startsWith(`${REPO_PATH}/git/commits/`)
    ) {
      return jsonResponse({
        sha: headSha,
        tree: { sha: treeSha },
      });
    }

    if (method === 'GET' && url.pathname === `${REPO_PATH}/git/trees/${treeSha}`) {
      return jsonResponse({
        sha: treeSha,
        truncated: false,
        tree: [...files.entries()].map(([path, file]) => ({
          path,
          mode: '100644',
          type: 'blob',
          sha: file.sha,
        })),
      });
    }

    if (method === 'GET' && url.pathname.startsWith(`${REPO_PATH}/git/blobs/`)) {
      const sha = decodeURIComponent(url.pathname.split('/').pop() ?? '');
      const content = blobContents.get(sha);

      if (!content) {
        return jsonResponse({ message: 'Not Found' }, 404);
      }

      const body = new ArrayBuffer(content.byteLength);
      new Uint8Array(body).set(content);
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
      });
    }

    if (method === 'POST' && url.pathname === `${REPO_PATH}/git/blobs`) {
      const content = String(body?.content ?? '');
      const bytes = new Uint8Array(Buffer.from(content, 'base64'));
      counter += 1;
      const sha = `created-blob-${counter}`;
      blobContents.set(sha, bytes);
      return jsonResponse({ sha }, 201);
    }

    if (method === 'POST' && url.pathname === `${REPO_PATH}/git/trees`) {
      counter += 1;
      pendingTree = (body?.tree ?? []) as typeof pendingTree;
      return jsonResponse({ sha: `created-tree-${counter}`, tree: [] }, 201);
    }

    if (method === 'POST' && url.pathname === `${REPO_PATH}/git/commits`) {
      counter += 1;
      pendingCommit = {
        tree: String(body?.tree ?? ''),
        parents: (body?.parents ?? []) as string[],
        message: String(body?.message ?? ''),
      };
      return jsonResponse({ sha: `created-commit-${counter}`, tree: { sha: pendingCommit.tree } }, 201);
    }

    if (
      method === 'PATCH' &&
      url.pathname === `${REPO_PATH}/git/refs/heads/main`
    ) {
      if (patchConflicts > 0) {
        patchConflicts -= 1;

        if (options.patchConflictChangesFile) {
          setFile(PROFILE_PATH, '{"name":"外部同时修改"}\n');
        } else {
          counter += 1;
          headSha = `external-head-${counter}`;
          treeSha = `external-tree-${counter}`;
        }

        pendingTree = [];
        pendingCommit = null;
        return jsonResponse({ message: 'Update is not a fast forward' }, 422);
      }

      if (!pendingCommit) {
        return jsonResponse({ message: 'missing commit' }, 422);
      }

      for (const entry of pendingTree) {
        if (entry.sha === null) {
          files.delete(entry.path);
          continue;
        }

        const content =
          blobContents.get(entry.sha) ??
          [...files.values()].find((file) => file.sha === entry.sha)?.content;

        if (!content) {
          return jsonResponse({ message: 'missing blob' }, 422);
        }

        files.set(entry.path, { sha: entry.sha, content });
      }

      headSha = String(body?.sha ?? '');
      treeSha = pendingCommit.tree;
      pendingTree = [];
      pendingCommit = null;
      return jsonResponse({ object: { sha: headSha, type: 'commit' } });
    }

    return jsonResponse({ message: `Unhandled ${method} ${url.pathname}` }, 500);
  };

  return {
    fetchImpl: fetchImpl as unknown as typeof fetch,
    calls,
    files,
    setFile,
    deleteFile,
    get headSha() {
      return headSha;
    },
  };
}

function baseFiles(): Record<string, string> {
  return {
    [PROFILE_PATH]: '{"name":"old"}\n',
    [ABOUT_PATH]: '---\ntitle: 关于我\n---\n\n旧正文\n',
    [`${POSTS_DIRECTORY}/old-post.mdx`]:
      '---\ntitle: Old\ndescription: old description text\npubDate: 2026-01-01\ntags: [Test]\n---\n\nOld body\n',
    [`${PROJECTS_DIRECTORY}/atlas.mdx`]:
      '---\ntitle: Atlas\nsummary: old project summary text\ntype: product\nyear: 2025\nrole: Dev\nstatus: live\nstack: [TS]\n---\n\nProject body\n',
    [`${BOOKS_DIRECTORY}/guide.mdx`]:
      '---\ntitle: Guide\nauthor: Tester\ndescription: old book description text\nyear: 2026\ntags: [Java]\npdf: /files/books/guide.pdf\n---\n\nBook intro\n',
    'README.md': '# Repo',
  };
}

function makeClient(mock: ReturnType<typeof createMockGitHub>): GitHubClient {
  return new GitHubClient(
    {
      token: TEST_TOKEN,
      owner: OWNER,
      repo: REPO,
      branch: 'main',
    },
    { fetchImpl: mock.fetchImpl },
  );
}

describe('GitHubClient connection', () => {
  it('connects, verifies permissions and loads only managed text files', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    const repo = await client.connect();

    expect(repo).toMatchObject({
      owner: OWNER,
      repo: REPO,
      branch: 'main',
      viewerLogin: 'wangpeng822',
      headSha: 'head-1',
    });
    expect([...repo.files.keys()].sort()).toEqual([
      ABOUT_PATH,
      `${BOOKS_DIRECTORY}/guide.mdx`,
      PROFILE_PATH,
      `${POSTS_DIRECTORY}/old-post.mdx`,
      `${PROJECTS_DIRECTORY}/atlas.mdx`,
    ].sort());
    expect(repo.files.has('README.md')).toBe(false);
    expect(mock.calls.every((call) => call.headers.get('Authorization') === `Bearer ${TEST_TOKEN}`)).toBe(true);
    expect(client.connected).toBe(true);
    expect(JSON.stringify(client)).not.toContain(TEST_TOKEN);
  });

  it('maps a 401 before making further requests', async () => {
    const mock = createMockGitHub({
      files: baseFiles(),
      userStatus: 401,
    });
    const client = makeClient(mock);

    await expect(client.connect()).rejects.toMatchObject({
      code: 'AUTH',
      status: 401,
    });
    expect(mock.calls).toHaveLength(1);
    await expect(client.connect()).rejects.not.toThrow(TEST_TOKEN);
  });
});

describe('GitHubClient atomic commits', () => {
  it('creates blobs, one tree, one commit and one fast-forward ref update', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    const repo = await client.connect();
    const connectCallCount = mock.calls.length;
    const profileChange = '{"name":"行星"}\n';
    const newPostPath = `${POSTS_DIRECTORY}/new-post.mdx`;
    const newPost = '---\ntitle: 新文章\n---\n\n新正文\n';
    const imagePath = 'src/assets/posts/new-cover.webp';
    const imageBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0]);

    const result = await client.commit(
      [
        {
          action: 'put',
          path: PROFILE_PATH,
          content: profileChange,
          expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
        },
        {
          action: 'delete',
          path: `${POSTS_DIRECTORY}/old-post.mdx`,
          expectedSha: repo.files.get(`${POSTS_DIRECTORY}/old-post.mdx`)?.sha ?? '',
        },
        {
          action: 'put',
          path: newPostPath,
          content: newPost,
          expectedSha: null,
        },
        {
          action: 'put',
          path: imagePath,
          content: imageBytes,
          expectedSha: null,
        },
      ],
      'content(admin): 批量更新',
    );

    const mutations = mock.calls.slice(connectCallCount);
    expect(mutations.map((call) => `${call.method} ${call.path}`)).toEqual([
      `GET ${REPO_PATH}/git/ref/heads/main`,
      `GET ${REPO_PATH}/git/commits/head-1`,
      `GET ${REPO_PATH}/git/trees/tree-1`,
      `POST ${REPO_PATH}/git/blobs`,
      `POST ${REPO_PATH}/git/blobs`,
      `POST ${REPO_PATH}/git/blobs`,
      `POST ${REPO_PATH}/git/trees`,
      `POST ${REPO_PATH}/git/commits`,
      `PATCH ${REPO_PATH}/git/refs/heads/main`,
    ]);

    const treeCall = mutations.find(
      (call) => call.method === 'POST' && call.path.endsWith('/git/trees'),
    );
    expect(treeCall?.body?.base_tree).toBe('tree-1');
    const entries = (treeCall?.body?.tree ?? []) as Array<Record<string, unknown>>;
    expect(entries.find((entry) => entry.path === `${POSTS_DIRECTORY}/old-post.mdx`)).toEqual({
      path: `${POSTS_DIRECTORY}/old-post.mdx`,
      mode: '100644',
      type: 'blob',
      sha: null,
    });
    expect(entries.find((entry) => entry.path === newPostPath)).toMatchObject({
      mode: '100644',
      type: 'blob',
    });
    expect(entries.find((entry) => entry.path === imagePath)).toMatchObject({
      mode: '100644',
      type: 'blob',
    });

    const commitCall = mutations.find(
      (call) => call.method === 'POST' && call.path.endsWith('/git/commits'),
    );
    expect(commitCall?.body).toMatchObject({
      message: 'content(admin): 批量更新',
      parents: ['head-1'],
    });
    const patchCall = mutations.find((call) => call.method === 'PATCH');
    expect(patchCall?.body).toMatchObject({
      sha: result.commitSha,
      force: false,
    });

    for (const call of mutations) {
      expect(call.bodyText).not.toContain(TEST_TOKEN);
      expect(call.path).not.toContain(TEST_TOKEN);
    }

    expect(result.commitUrl).toContain(`/commit/${result.commitSha}`);
    expect(result.actionsUrl).toContain('/actions');
    expect(result.files.get(PROFILE_PATH)?.content).toBe(profileChange);
    expect(result.files.has(`${POSTS_DIRECTORY}/old-post.mdx`)).toBe(false);
    expect(result.files.get(newPostPath)?.content).toBe(newPost);
    expect(result.files.has(imagePath)).toBe(false);
    expect(result.files.get(`${PROJECTS_DIRECTORY}/atlas.mdx`)?.content).toContain(
      'title: Atlas',
    );
  });

  it('aborts when a touched file changed remotely after loading', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    const repo = await client.connect();
    mock.setFile(PROFILE_PATH, '{"name":"external"}\n', 'remote-profile-sha');
    const callsBeforeCommit = mock.calls.length;

    await expect(
      client.commit(
        [
          {
            action: 'put',
            path: PROFILE_PATH,
            content: '{"name":"local"}\n',
            expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
          },
        ],
        'content(admin): 冲突测试',
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    const newCalls = mock.calls.slice(callsBeforeCommit);
    expect(newCalls.some((call) => call.method === 'POST')).toBe(false);
    expect(newCalls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('bypasses browser caching for every GitHub API request', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    const repo = await client.connect();
    await client.commit(
      [
        {
          action: 'put',
          path: PROFILE_PATH,
          content: '{"name":"禁用缓存"}\n',
          expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
        },
      ],
      'content(admin): 更新个人资料',
    );

    expect(mock.calls.length).toBeGreaterThan(5);
    expect(mock.calls.filter((call) => call.cache !== 'no-store')).toEqual([]);
  });

  it('re-reads the head and retries once when the ref moves during a commit', async () => {
    const mock = createMockGitHub({ files: baseFiles(), patchConflicts: 1 });
    const client = makeClient(mock);
    const repo = await client.connect();
    const connectCallCount = mock.calls.length;
    const profileChange = '{"name":"重试成功"}\n';

    const result = await client.commit(
      [
        {
          action: 'put',
          path: PROFILE_PATH,
          content: profileChange,
          expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
        },
      ],
      'content(admin): 更新个人资料',
    );

    const mutations = mock.calls.slice(connectCallCount);
    const refReads = mutations.filter(
      (call) =>
        call.method === 'GET' && call.path.endsWith('/git/ref/heads/main'),
    );
    const blobPosts = mutations.filter(
      (call) => call.method === 'POST' && call.path.endsWith('/git/blobs'),
    );
    const treePosts = mutations.filter(
      (call) => call.method === 'POST' && call.path.endsWith('/git/trees'),
    );
    const commitPosts = mutations.filter(
      (call) => call.method === 'POST' && call.path.endsWith('/git/commits'),
    );
    const patches = mutations.filter((call) => call.method === 'PATCH');

    expect(refReads).toHaveLength(2);
    expect(blobPosts).toHaveLength(1);
    expect(treePosts).toHaveLength(2);
    expect(commitPosts).toHaveLength(2);
    expect(patches).toHaveLength(2);
    expect(commitPosts[0]?.body?.parents).toEqual(['head-1']);
    const retryParents = commitPosts[1]?.body?.parents;
    expect(Array.isArray(retryParents) ? retryParents[0] : undefined).toMatch(
      /^external-head-/,
    );
    expect(treePosts[1]?.body?.base_tree).toMatch(/^external-tree-/);
    expect(patches[1]?.body?.sha).toBe(result.commitSha);
    expect(result.files.get(PROFILE_PATH)?.content).toBe(profileChange);
  });

  it('aborts the retry when a touched file changed during the conflicting update', async () => {
    const mock = createMockGitHub({
      files: baseFiles(),
      patchConflicts: 1,
      patchConflictChangesFile: true,
    });
    const client = makeClient(mock);
    const repo = await client.connect();

    await expect(
      client.commit(
        [
          {
            action: 'put',
            path: PROFILE_PATH,
            content: '{"name":"覆盖冲突"}\n',
            expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
          },
        ],
        'content(admin): 更新个人资料',
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('文件已在其他位置更新'),
    });

    expect(mock.calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
  });

  it('reports a conflict when the ref still moves on the final retry', async () => {
    const mock = createMockGitHub({ files: baseFiles(), patchConflicts: 2 });
    const client = makeClient(mock);
    const repo = await client.connect();

    await expect(
      client.commit(
        [
          {
            action: 'put',
            path: PROFILE_PATH,
            content: '{"name":"持续冲突"}\n',
            expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
          },
        ],
        'content(admin): 更新个人资料',
      ),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 422,
      message: expect.stringContaining('422'),
    });

    expect(mock.calls.filter((call) => call.method === 'PATCH')).toHaveLength(2);
  });

  it('aborts when creating a path that already exists', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    await client.connect();
    const target = `${POSTS_DIRECTORY}/already-there.mdx`;
    mock.setFile(target, 'external content', 'external-new-sha');

    await expect(
      client.commit(
        [
          {
            action: 'put',
            path: target,
            content: 'local content',
            expectedSha: null,
          },
        ],
        'content(admin): 新建冲突',
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('refreshes unrelated managed files that changed remotely', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    const repo = await client.connect();
    const projectPath = `${PROJECTS_DIRECTORY}/atlas.mdx`;
    const refreshedProject = '---\ntitle: Atlas Remote\n---\n\nRemote update\n';
    mock.setFile(projectPath, refreshedProject, 'remote-project-sha');

    const result = await client.commit(
      [
        {
          action: 'put',
          path: PROFILE_PATH,
          content: '{"name":"local"}\n',
          expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
        },
      ],
      'content(admin): 更新资料',
    );

    expect(result.files.get(projectPath)).toMatchObject({
      sha: 'remote-project-sha',
      content: refreshedProject,
    });
    expect(
      mock.calls.some(
        (call) =>
          call.method === 'GET' &&
          call.path.endsWith('/git/blobs/remote-project-sha'),
      ),
    ).toBe(true);
  });

  it('removes unrelated managed files deleted remotely', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    const repo = await client.connect();
    const projectPath = `${PROJECTS_DIRECTORY}/atlas.mdx`;
    mock.deleteFile(projectPath);

    const result = await client.commit(
      [
        {
          action: 'put',
          path: PROFILE_PATH,
          content: '{"name":"local"}\n',
          expectedSha: repo.files.get(PROFILE_PATH)?.sha ?? null,
        },
      ],
      'content(admin): 更新资料',
    );

    expect(result.files.has(projectPath)).toBe(false);
  });

  it('blocks protected paths before making any remote request', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    await client.connect();
    const callsBefore = mock.calls.length;

    await expect(
      client.commit(
        [
          {
            action: 'put',
            path: '.github/workflows/deploy.yml',
            content: 'malicious: true',
            expectedSha: null,
          },
        ],
        'content(admin): 非法路径',
      ),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      message: expect.stringContaining('受保护路径'),
    });
    expect(mock.calls).toHaveLength(callsBefore);
  });

  it('rejects mismatched content types for managed paths', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    await client.connect();

    await expect(
      client.commit(
        [
          {
            action: 'put',
            path: PROFILE_PATH,
            content: new Uint8Array([1, 2, 3]),
            expectedSha: currentProfileSha(mock),
          },
        ],
        'content(admin): 类型不匹配',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('commits a book metadata file and PDF as one atomic binary change', async () => {
    const mock = createMockGitHub({ files: baseFiles() });
    const client = makeClient(mock);
    await client.connect();
    const bookPath = `${BOOKS_DIRECTORY}/new-book.mdx`;
    const pdfPath = 'public/files/books/new-book.pdf';
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n%%EOF\n');

    const result = await client.commit(
      [
        {
          action: 'put',
          path: bookPath,
          content: '---\ntitle: 新书\n---\n',
          expectedSha: null,
        },
        {
          action: 'put',
          path: pdfPath,
          content: pdfBytes,
          expectedSha: null,
        },
      ],
      'content(admin): 新建书籍「新书」',
    );

    expect(result.files.has(bookPath)).toBe(true);
    expect(mock.files.has(pdfPath)).toBe(true);
    expect(mock.files.get(pdfPath)?.content).toEqual(pdfBytes);
    expect(
      mock.calls.filter(
        (call) => call.method === 'POST' && call.path.endsWith('/git/commits'),
      ),
    ).toHaveLength(1);
  });
});

function currentProfileSha(mock: ReturnType<typeof createMockGitHub>): string {
  return mock.files.get(PROFILE_PATH)?.sha ?? '';
}

describe('GitHub helpers', () => {
  it('UTF-8 base64 handles Chinese and emoji', () => {
    const value = '行星 · 本地优先 🚀';
    const encoded = encodeUtf8Base64(value);
    expect(Buffer.from(encoded, 'base64').toString('utf8')).toBe(value);
  });

  it('base64 handles padding and arbitrary bytes', () => {
    for (const bytes of [
      new Uint8Array([]),
      new Uint8Array([1]),
      new Uint8Array([1, 2]),
      new Uint8Array([1, 2, 3]),
      new Uint8Array([255, 254, 253, 252]),
    ]) {
      expect(
        Buffer.from(encodeBytesBase64(bytes), 'base64').toString('hex'),
      ).toBe(Buffer.from(bytes).toString('hex'));
    }
  });

  it('maps common GitHub failures to actionable Chinese messages', () => {
    expect(mapGitHubFailure(401, 'user')).toMatchObject({
      code: 'AUTH',
      message: expect.stringContaining('401'),
    });
    expect(mapGitHubFailure(403, 'write')).toMatchObject({
      code: 'FORBIDDEN',
      message: expect.stringContaining('Contents'),
    });
    expect(mapGitHubFailure(403, 'repo', true)).toMatchObject({
      code: 'RATE_LIMIT',
    });
    expect(mapGitHubFailure(404, 'ref').message).toContain('分支');
    expect(mapGitHubFailure(422, 'update-ref')).toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('刷新'),
    });
  });

  it('GitHubError never requires exposing a token', () => {
    const error = mapGitHubFailure(401, 'user');
    expect(error).toBeInstanceOf(GitHubError);
    expect(error.message).not.toContain(TEST_TOKEN);
  });
});
