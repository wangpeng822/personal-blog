import {
  actionButton,
  card,
  checkField,
  el,
  field,
  selectInput,
  textArea,
  textInput,
} from './dom';
import {
  GitHubClient,
  getErrorMessage,
} from '../lib/admin/github';
import {
  buildBookPdfLocation,
  prepareBookPdf,
} from '../lib/admin/files';
import { fetchGitHubProjectDetails } from '../lib/admin/git-import';
import {
  batchEntryKey,
  buildBatchConfirmation,
  buildBatchCommitMessage,
  buildGithubProjectsHiddenUpdate,
  collectBatchChanges,
  findBatchPut,
  removeBatchEntry,
  upsertBatchEntry,
  type BatchChangeEntry,
  type BatchVisibilityAction,
  type GithubRepositoryBatchReference,
} from '../lib/admin/batch';
import {
  createGithubProjectSyncRequest,
  GITHUB_FULL_NAME_PATTERN,
  parseGithubProjectsHiddenState,
  summarizeGithubProjectSync,
} from '../lib/admin/github-projects';
import {
  buildImageLocation,
  prepareRasterImage,
  type ImageUploadKind,
} from '../lib/admin/images';
import {
  getBookExtraFields,
  getPostExtraFields,
  getProjectExtraFields,
  parseMarkdownDocument,
  serializeMarkdownDocument,
} from '../lib/admin/mdx';
import { setProjectDraftInSource } from '../lib/admin/project-visibility';
import {
  ABOUT_PATH,
  BOOKS_DIRECTORY,
  CONTENT_PATH_PATTERN,
  GITHUB_PROJECTS_HIDDEN_PATH,
  GITHUB_PROJECTS_SYNC_REQUEST_PATH,
  GITHUB_PROJECTS_STATE_PATH,
  POSTS_DIRECTORY,
  PROFILE_PATH,
  PROJECTS_DIRECTORY,
  isPdfFirstPageCoverPath,
  isValidSlug,
} from '../lib/admin/paths';
import { renderPdfFirstPageCover } from '../lib/admin/pdf-cover';
import type {
  AboutData,
  BookData,
  CommitChange,
  CommitResult,
  ContentEntry,
  ExtraRecord,
  FocusItem,
  PostData,
  ProfileData,
  ProjectAccent,
  ProjectData,
  ProjectLinkMode,
  ProjectStatus,
  ProjectType,
  SocialIcon,
  TimelineItem,
} from '../lib/admin/types';
import {
  ValidationError,
  parseListInput,
  suggestAsciiSlug,
  validateAboutData,
  validateBookData,
  validateConnectionInput,
  validatePostData,
  validateProfileData,
  validateProjectData,
} from '../lib/admin/validation';

type AdminTab = 'profile' | 'posts' | 'projects' | 'books';

interface AboutState {
  data: AboutData;
  body: string;
  extra: ExtraRecord;
  source: string;
}

interface HydratedState {
  profile: ProfileData;
  profileExtra: ExtraRecord;
  about: AboutState;
  posts: Array<ContentEntry<PostData>>;
  projects: Array<ContentEntry<ProjectData>>;
  books: Array<ContentEntry<BookData>>;
}

interface EditorBase<T> {
  mode: 'new' | 'edit';
  originalPath: string | null;
  originalSource: string;
  slug: string;
  slugTouched: boolean;
  data: T;
  body: string;
  extra: ExtraRecord;
  dirty: boolean;
  pendingKey?: string;
}

interface PostEditor extends EditorBase<PostData> {
  kind: 'post';
}

interface ProjectEditor extends EditorBase<ProjectData> {
  kind: 'project';
}

interface BookEditor extends EditorBase<BookData> {
  kind: 'book';
}

type ContentEditor = PostEditor | ProjectEditor | BookEditor;

interface PendingBatchEntry extends BatchChangeEntry {
  mode: 'new' | 'edit';
  originalPath: string | null;
  originalSource: string;
  slug: string;
  slugTouched: boolean;
  data: PostData | ProjectData | BookData;
  body: string;
  extra: ExtraRecord;
  draft: boolean;
  githubRepository?: GithubRepositoryBatchReference;
}

interface StagedImage {
  slot: string;
  kind: ImageUploadKind;
  repositoryPath: string;
  referencePath: string;
  bytes: Uint8Array;
  previewUrl: string;
  originalName: string;
}

interface StagedBookPdf {
  repositoryPath: string;
  referencePath: string;
  bytes: Uint8Array;
  previewUrl: string;
  originalName: string;
  size: number;
}

interface AppState {
  base: string;
  client: GitHubClient | null;
  repo: Awaited<ReturnType<GitHubClient['connect']>> | null;
  activeTab: AdminTab;
  profile: ProfileData | null;
  profileExtra: ExtraRecord;
  profileOriginal: string;
  profileDirty: boolean;
  about: AboutState | null;
  aboutOriginal: { title: string; body: string };
  posts: Array<ContentEntry<PostData>>;
  projects: Array<ContentEntry<ProjectData>>;
  books: Array<ContentEntry<BookData>>;
  editor: ContentEditor | null;
  pendingEntries: PendingBatchEntry[];
  stagedImages: Map<string, StagedImage>;
  stagedBookPdf: StagedBookPdf | null;
  previewOverrides: Map<string, string>;
  postsQuery: string;
  postsStatus: 'all' | 'published' | 'draft';
  projectsQuery: string;
  projectsStatus: 'all' | 'published' | 'draft';
  booksQuery: string;
  booksStatus: 'all' | 'published' | 'draft';
  busy: boolean;
}

const KNOWN_PROFILE_KEYS = new Set([
  'name',
  'englishName',
  'initials',
  'role',
  'location',
  'timezone',
  'availability',
  'since',
  'email',
  'avatar',
  'shortBio',
  'heroBio',
  'aboutLead',
  'aboutBio',
  'skills',
  'focus',
  'timeline',
  'socials',
]);

const PROJECT_TYPE_OPTIONS: Array<{ value: ProjectType; label: string }> = [
  { value: 'product', label: '产品 · product' },
  { value: 'open-source', label: '开源项目 · open-source' },
  { value: 'experiment', label: '实验项目 · experiment' },
  { value: 'client', label: '合作项目 · client' },
];

const PROJECT_STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: 'live', label: '已上线 · live' },
  { value: 'building', label: '持续构建 · building' },
  { value: 'archived', label: '已归档 · archived' },
];

const ACCENT_OPTIONS: Array<{ value: ProjectAccent; label: string }> = [
  { value: 'blue', label: '钴蓝 · blue' },
  { value: 'lime', label: '荧光绿 · lime' },
  { value: 'coral', label: '珊瑚 · coral' },
  { value: 'lavender', label: '薰衣草 · lavender' },
  { value: 'ink', label: '墨黑 · ink' },
];

const LINK_MODE_OPTIONS: Array<{ value: ProjectLinkMode; label: string }> = [
  { value: 'internal', label: '站内详情页 · internal' },
  { value: 'external', label: '直接前往主链接 · external' },
];

const SOCIAL_ICON_OPTIONS: Array<{ value: SocialIcon; label: string }> = [
  { value: 'github', label: 'GitHub' },
  { value: 'x', label: 'X / Twitter' },
  { value: 'mail', label: 'Email' },
  { value: 'rss', label: 'RSS' },
];

const state: AppState = {
  base: '/',
  client: null,
  repo: null,
  activeTab: 'profile',
  profile: null,
  profileExtra: {},
  profileOriginal: '',
  profileDirty: false,
  about: null,
  aboutOriginal: { title: '', body: '' },
  posts: [],
  projects: [],
  books: [],
  editor: null,
  pendingEntries: [],
  stagedImages: new Map(),
  stagedBookPdf: null,
  previewOverrides: new Map(),
  postsQuery: '',
  postsStatus: 'all',
  projectsQuery: '',
  projectsStatus: 'all',
  booksQuery: '',
  booksStatus: 'all',
  busy: false,
};

let root: HTMLElement | null = null;
let workspace: HTMLElement | null = null;
let notice: HTMLElement | null = null;
let loader: HTMLElement | null = null;
let dirtyBadge: HTMLElement | null = null;
let pendingButton: HTMLButtonElement | null = null;

function withBase(path: string): string {
  const normalized = path.replace(/^\/+/, '');
  return normalized ? `${state.base}${normalized}` : state.base;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function todayString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function omitKnown(
  source: Record<string, unknown>,
  known: Set<string>,
): ExtraRecord {
  return Object.fromEntries(
    Object.entries(source).filter(([key]) => !known.has(key)),
  );
}

function normalizeBodyForComparison(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '');
}

function currentSha(path: string): string | null {
  return state.repo?.files.get(path)?.sha ?? null;
}

function normalizeLoadedData(files: Map<string, { content: string }>): HydratedState {
  const profileFile = files.get(PROFILE_PATH);
  const aboutFile = files.get(ABOUT_PATH);

  if (!profileFile || !aboutFile) {
    throw new Error('仓库缺少个人资料或关于页文件，请先推送当前版本的完整代码。');
  }

  let rawProfile: unknown;

  try {
    rawProfile = JSON.parse(profileFile.content);
  } catch {
    throw new Error(`${PROFILE_PATH} 不是有效的 JSON，请先修复该文件。`);
  }

  let profile: ProfileData;
  let about: AboutState;

  try {
    profile = validateProfileData(rawProfile);
    const aboutDocument = parseMarkdownDocument(aboutFile.content);
    const aboutData = validateAboutData(aboutDocument.data);
    about = {
      data: aboutData,
      body: aboutDocument.body,
      extra: omitKnown(aboutDocument.data, new Set(['title'])),
      source: aboutFile.content,
    };
  } catch (error) {
    throw new Error(`无法读取基础资料：${getErrorMessage(error)}`);
  }

  const posts: Array<ContentEntry<PostData>> = [];
  const projects: Array<ContentEntry<ProjectData>> = [];
  const books: Array<ContentEntry<BookData>> = [];

  for (const [path, file] of files) {
    const match = CONTENT_PATH_PATTERN.exec(path);

    if (!match) {
      continue;
    }

    try {
      const document = parseMarkdownDocument(file.content);

      if (match[1] === 'posts') {
        const data = validatePostData(document.data);
        posts.push({
          path,
          format: match[3] as 'md' | 'mdx',
          data,
          body: document.body,
          source: file.content,
          extra: getPostExtraFields(document.data),
        });
      } else if (match[1] === 'projects') {
        const data = validateProjectData(document.data);
        projects.push({
          path,
          format: match[3] as 'md' | 'mdx',
          data,
          body: document.body,
          source: file.content,
          extra: getProjectExtraFields(document.data),
        });
      } else {
        const data = validateBookData(document.data);
        books.push({
          path,
          format: match[3] as 'md' | 'mdx',
          data,
          body: document.body,
          source: file.content,
          extra: getBookExtraFields(document.data),
        });
      }
    } catch (error) {
      throw new Error(`无法读取 ${path}：${getErrorMessage(error)}`);
    }
  }

  posts.sort(
    (left, right) =>
      right.data.pubDate.localeCompare(left.data.pubDate) ||
      left.data.title.localeCompare(right.data.title, 'zh-CN'),
  );
  projects.sort(compareProjects);
  books.sort(compareBooks);

  return {
    profile,
    profileExtra: omitKnown(
      rawProfile as Record<string, unknown>,
      KNOWN_PROFILE_KEYS,
    ),
    about,
    posts,
    projects,
    books,
  };
}

function compareProjects(
  left: ContentEntry<ProjectData>,
  right: ContentEntry<ProjectData>,
): number {
  if (left.data.featured !== right.data.featured) {
    return left.data.featured ? -1 : 1;
  }

  const leftOrder = left.data.order ?? 999;
  const rightOrder = right.data.order ?? 999;

  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }

  return (
    right.data.year.localeCompare(left.data.year) ||
    left.data.title.localeCompare(right.data.title, 'zh-CN')
  );
}

function compareBooks(
  left: ContentEntry<BookData>,
  right: ContentEntry<BookData>,
): number {
  if (left.data.featured !== right.data.featured) {
    return left.data.featured ? -1 : 1;
  }

  const leftOrder = left.data.order ?? 999;
  const rightOrder = right.data.order ?? 999;

  if (leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }

  return (
    (right.data.year ?? '').localeCompare(left.data.year ?? '') ||
    left.data.title.localeCompare(right.data.title, 'zh-CN')
  );
}

function hasUnsavedWork(): boolean {
  return (
    state.profileDirty ||
    Boolean(state.editor?.dirty) ||
    state.pendingEntries.length > 0 ||
    state.stagedImages.size > 0 ||
    Boolean(state.stagedBookPdf)
  );
}

function updatePendingBatchUi(): void {
  if (!pendingButton) {
    return;
  }

  const count = state.pendingEntries.length;
  pendingButton.hidden = count === 0;
  pendingButton.textContent = count > 0 ? `统一提交 ${count} 项` : '统一提交';
  pendingButton.disabled = state.busy || count === 0;
}

function updateDirtyIndicators(): void {
  if (dirtyBadge) {
    dirtyBadge.hidden = !hasUnsavedWork();
  }

  updatePendingBatchUi();
}

function markProfileDirty(): void {
  state.profileDirty = true;
  updateDirtyIndicators();
}

function markEditorDirty(editor: ContentEditor): void {
  editor.dirty = true;
  updateDirtyIndicators();
}

function updateShellMeta(): void {
  const postCount = document.getElementById('nav-post-count');
  const projectCount = document.getElementById('nav-project-count');
  const bookCount = document.getElementById('nav-book-count');
  const repoLabel = document.getElementById('admin-repo-label');

  if (postCount) {
    postCount.textContent = String(state.posts.length);
  }

  if (projectCount) {
    projectCount.textContent = String(state.projects.length);
  }

  if (bookCount) {
    bookCount.textContent = String(state.books.length);
  }

  if (repoLabel && state.repo) {
    repoLabel.textContent = `${state.repo.owner}/${state.repo.repo} · ${state.repo.branch} · ${state.repo.headSha.slice(0, 7)}`;
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>(
    '[data-admin-tab]',
  )) {
    const selected = button.dataset.adminTab === state.activeTab;
    button.classList.toggle('is-active', selected);

    if (selected) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  }

  updateDirtyIndicators();
}

function setBusy(busy: boolean, label = '正在处理…'): void {
  state.busy = busy;
  root?.classList.toggle('is-busy', busy);

  if (workspace) {
    workspace.inert = busy;
    workspace.setAttribute('aria-busy', String(busy));
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>(
    '.js-admin-action',
  )) {
    button.disabled = busy;
  }

  if (loader) {
    loader.hidden = !busy;
    const text = loader.querySelector<HTMLElement>('.adm-loader__text');

    if (text) {
      text.textContent = label;
    }
  }
}

async function perform(
  label: string,
  action: () => Promise<void>,
): Promise<void> {
  if (state.busy) {
    return;
  }

  setBusy(true, label);

  try {
    await action();
  } catch (error) {
    showNotice(getErrorMessage(error), 'error');
  } finally {
    setBusy(false);
  }
}

function clearNotice(): void {
  if (!notice) {
    return;
  }

  notice.replaceChildren();
  notice.hidden = true;
  notice.className = 'adm-notice';
}

function showNotice(
  message: string,
  type: 'success' | 'error' | 'info',
  links: Array<{ label: string; href: string }> = [],
): void {
  if (!notice) {
    return;
  }

  notice.className = `adm-notice adm-notice--${type}`;
  notice.hidden = false;
  notice.replaceChildren(
    el(
      'div',
      { className: 'adm-notice__content' },
      el('strong', {
        text:
          type === 'success'
            ? '已完成'
            : type === 'error'
              ? '操作未完成'
              : '提示',
      }),
      el('p', { text: message }),
      links.length > 0
        ? el(
            'div',
            { className: 'adm-notice__links' },
            ...links.map((link) =>
              el('a', {
                text: `${link.label} ↗`,
                attrs: {
                  href: link.href,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                },
              }),
            ),
          )
        : null,
    ),
    el(
      'button',
      {
        className: 'adm-notice__close',
        text: '关闭',
        attrs: { type: 'button', 'aria-label': '关闭提示' },
      },
    ),
  );
  notice.querySelector('button')?.addEventListener('click', clearNotice);
}

function clearPreviewOverrides(): void {
  for (const url of state.previewOverrides.values()) {
    URL.revokeObjectURL(url);
  }

  state.previewOverrides.clear();
}

function discardStagedImage(slot: string, keepPreview = false): void {
  const staged = state.stagedImages.get(slot);

  if (!staged) {
    return;
  }

  state.stagedImages.delete(slot);

  if (keepPreview) {
    state.previewOverrides.set(staged.referencePath, staged.previewUrl);
  } else {
    URL.revokeObjectURL(staged.previewUrl);
  }
}

function discardStagedBookPdf(): void {
  if (!state.stagedBookPdf) {
    return;
  }

  URL.revokeObjectURL(state.stagedBookPdf.previewUrl);
  state.stagedBookPdf = null;
}

function discardContentStaging(): void {
  discardStagedImage('content-cover');
  discardStagedBookPdf();
}

function discardAllStagedImages(keepProfilePreview = false): void {
  for (const slot of [...state.stagedImages.keys()]) {
    discardStagedImage(slot, keepProfilePreview && slot === 'profile-avatar');
  }

  discardStagedBookPdf();
}

function bytesToBlob(bytes: Uint8Array): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer]);
}

async function stageImage(
  slot: string,
  kind: ImageUploadKind,
  file: File,
): Promise<StagedImage> {
  const prepared = await prepareRasterImage(file);
  const randomPart =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const nonce = `${Date.now().toString(36)}-${randomPart}`;
  const location = buildImageLocation(
    kind,
    file.name,
    prepared.extension,
    nonce,
  );

  discardStagedImage(slot);
  const staged: StagedImage = {
    slot,
    kind,
    repositoryPath: location.repositoryPath,
    referencePath: location.referencePath,
    bytes: prepared.bytes,
    previewUrl: URL.createObjectURL(bytesToBlob(prepared.bytes)),
    originalName: file.name,
  };
  state.stagedImages.set(slot, staged);
  return staged;
}

function bytesToPdfBlob(bytes: Uint8Array): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: 'application/pdf' });
}

async function stageBookPdf(file: File): Promise<StagedBookPdf> {
  const prepared = await prepareBookPdf(file);
  const randomPart =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const nonce = `${Date.now().toString(36)}-${randomPart}`;
  const location = buildBookPdfLocation(file.name, nonce);

  discardStagedBookPdf();
  const staged: StagedBookPdf = {
    repositoryPath: location.repositoryPath,
    referencePath: location.referencePath,
    bytes: prepared.bytes,
    previewUrl: URL.createObjectURL(bytesToPdfBlob(prepared.bytes)),
    originalName: file.name,
    size: file.size,
  };
  state.stagedBookPdf = staged;
  return staged;
}

function requireAppState(): {
  client: GitHubClient;
  repo: NonNullable<AppState['repo']>;
  profile: ProfileData;
  about: AboutState;
} {
  if (!state.client || !state.repo || !state.profile || !state.about) {
    throw new Error('后台尚未连接仓库，请重新加载页面。');
  }

  return {
    client: state.client,
    repo: state.repo,
    profile: state.profile,
    about: state.about,
  };
}

function buildCommitNotice(result: CommitResult): Array<{ label: string; href: string }> {
  return [
    { label: '查看本次提交', href: result.commitUrl },
    { label: '查看部署进度', href: result.actionsUrl },
  ];
}

function applyHydratedData(
  hydrated: HydratedState,
  preserveProfile: boolean,
): void {
  if (!preserveProfile) {
    state.profile = hydrated.profile;
    state.profileExtra = hydrated.profileExtra;
    state.profileOriginal = JSON.stringify(
      { ...hydrated.profileExtra, ...hydrated.profile },
      null,
      2,
    ) + '\n';
    state.about = hydrated.about;
    state.aboutOriginal = {
      title: hydrated.about.data.title,
      body: hydrated.about.body,
    };
  }

  state.posts = hydrated.posts;
  state.projects = hydrated.projects;
  state.books = hydrated.books;
}

function handleCommitSuccess(
  result: CommitResult,
  successMessage: string,
  scope: 'profile' | 'content',
): void {
  if (!state.repo) {
    return;
  }

  const previousFiles = state.repo.files;
  const hydrated = normalizeLoadedData(result.files);
  const nextFiles = new Map(result.files);

  if (scope === 'content' && state.profileDirty) {
    for (const preservedPath of [PROFILE_PATH, ABOUT_PATH]) {
      const previousFile = previousFiles.get(preservedPath);

      if (previousFile) {
        nextFiles.set(preservedPath, previousFile);
      } else {
        nextFiles.delete(preservedPath);
      }
    }
  }

  state.repo = {
    ...state.repo,
    headSha: result.commitSha,
    files: nextFiles,
  };

  if (scope === 'profile') {
    discardStagedImage('profile-avatar', true);
    state.profileDirty = false;
    applyHydratedData(hydrated, false);
  } else {
    discardContentStaging();
    state.editor = null;
    applyHydratedData(hydrated, state.profileDirty);
  }

  renderActiveTab();
  updateShellMeta();
  showNotice(successMessage, 'success', buildCommitNotice(result));
}

function discardPendingEntry(key: string): void {
  state.pendingEntries = removeBatchEntry(state.pendingEntries, key);
  renderActiveTab();
  updateShellMeta();
  showNotice('已从待提交队列移除该修改。', 'info');
}

function restorePendingAssets(entry: PendingBatchEntry): void {
  discardContentStaging();

  for (const change of entry.changes) {
    if (change.action !== 'put' || typeof change.content === 'string') {
      continue;
    }

    const bytes = change.content;
    const filename = change.path.split('/').pop() ?? 'asset';

    if (change.path.startsWith('src/assets/')) {
      const referencePath = `../../assets/${change.path.slice('src/assets/'.length)}`;
      const kind: ImageUploadKind =
        entry.kind === 'book'
          ? 'book-cover'
          : entry.kind === 'project'
            ? 'project-cover'
            : 'post-cover';
      state.stagedImages.set('content-cover', {
        slot: 'content-cover',
        kind,
        repositoryPath: change.path,
        referencePath,
        bytes,
        previewUrl: URL.createObjectURL(bytesToBlob(bytes)),
        originalName: filename,
      });
    } else if (change.path.startsWith('public/files/books/')) {
      state.stagedBookPdf = {
        repositoryPath: change.path,
        referencePath: `/${change.path.slice('public/'.length)}`,
        bytes,
        previewUrl: URL.createObjectURL(bytesToPdfBlob(bytes)),
        originalName: filename,
        size: bytes.byteLength,
      };
    }
  }
}

function openPendingEntry(entry: PendingBatchEntry): void {
  if (entry.action !== 'put') {
    return;
  }

  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  restorePendingAssets(entry);
  const base = {
    mode: entry.mode,
    originalPath: entry.originalPath,
    originalSource: entry.originalSource,
    slug: entry.slug,
    slugTouched: entry.slugTouched,
    body: entry.body,
    extra: clone(entry.extra),
    dirty: false,
    pendingKey: entry.key,
  };

  if (entry.kind === 'post') {
    state.editor = {
      ...base,
      kind: 'post',
      data: clone(entry.data as PostData),
    };
    state.activeTab = 'posts';
  } else if (entry.kind === 'project') {
    state.editor = {
      ...base,
      kind: 'project',
      data: clone(entry.data as ProjectData),
    };
    state.activeTab = 'projects';
  } else {
    state.editor = {
      ...base,
      kind: 'book',
      data: clone(entry.data as BookData),
    };
    state.activeTab = 'books';
  }

  renderActiveTab();
}

function stageContentEditor(
  editor: ContentEditor,
  input: {
    path: string;
    changes: CommitChange[];
    title: string;
    draft: boolean;
    noun: string;
    note?: string;
  },
): void {
  const entry: PendingBatchEntry = {
    key: batchEntryKey(editor.kind, input.path),
    kind: editor.kind,
    action: 'put',
    path: input.path,
    title: input.title,
    changes: input.changes,
    mode: editor.mode,
    originalPath: editor.originalPath,
    originalSource: editor.originalSource,
    slug: editor.slug,
    slugTouched: editor.slugTouched,
    data: clone(editor.data),
    body: editor.body,
    extra: clone(editor.extra),
    draft: input.draft,
  };

  state.pendingEntries = upsertBatchEntry(
    state.pendingEntries,
    entry,
    editor.pendingKey,
  );
  discardContentStaging();
  state.editor = null;
  renderActiveTab();
  updateShellMeta();
  showNotice(
    `${input.noun}「${input.title}」已加入待提交队列（共 ${state.pendingEntries.length} 项）。继续编辑其他内容，完成后点击顶部“统一提交”。${input.note ?? ''}`,
    'info',
  );
}

function finishEditorWithoutChanges(editor: ContentEditor): void {
  if (editor.pendingKey) {
    state.pendingEntries = removeBatchEntry(
      state.pendingEntries,
      editor.pendingKey,
    );
    discardContentStaging();
    state.editor = null;
    renderActiveTab();
    updateShellMeta();
    showNotice('修改已还原，已从待提交队列移除。', 'info');
    return;
  }

  editor.dirty = false;
  updateDirtyIndicators();
  showNotice('没有检测到需要提交的修改。', 'info');
}

function renderPendingPanel(
  kind: PendingBatchEntry['kind'],
): HTMLElement | null {
  const entries = state.pendingEntries.filter((entry) => entry.kind === kind);

  if (entries.length === 0) {
    return null;
  }

  const noun =
    kind === 'post' ? '文章' : kind === 'project' ? '项目' : '书籍';

  return el(
    'section',
    {
      className: 'adm-batch-panel',
      attrs: { 'aria-label': `待提交${noun}` },
    },
    el(
      'div',
      { className: 'adm-batch-panel__head' },
      el(
        'div',
        {},
        el('p', { className: 'adm-kicker', text: 'PENDING / BATCH' }),
        el('h2', { text: `待提交${noun} · ${entries.length} 项` }),
        el('p', {
          text: '这些修改尚未写入 GitHub。可以继续编辑其他内容，最后点击顶部“统一提交”一次完成；队列只保存在当前页面，刷新、关闭或退出会丢失。',
        }),
      ),
      el('span', {
        className: 'adm-pill adm-pill--accent',
        text: '尚未提交',
      }),
    ),
    el(
      'div',
      { className: 'adm-batch-list' },
      ...entries.map((entry) => {
        const visibilityLabel =
          entry.action !== 'put'
            ? null
            : entry.visibilityAction === 'hide'
              ? '隐藏'
              : entry.visibilityAction === 'show'
                ? '显示'
                : null;
        const badge =
          entry.action === 'delete'
            ? '待删除'
            : visibilityLabel
              ? `待${visibilityLabel}`
              : entry.mode === 'new'
                ? '待新建'
                : '待更新';
        const title =
          entry.action === 'delete'
            ? `删除${noun}「${entry.title}」`
            : visibilityLabel
              ? `${visibilityLabel}${noun}「${entry.title}」`
              : entry.title;
        const actions: HTMLButtonElement[] = [];

        if (entry.action === 'put') {
          const edit = actionButton('继续编辑', 'secondary', { small: true });
          edit.addEventListener('click', () => openPendingEntry(entry));
          actions.push(edit);
        }

        const remove = actionButton(
          entry.action === 'delete'
            ? '取消删除'
            : visibilityLabel
              ? `取消${visibilityLabel}`
              : '移出队列',
          'ghost',
          { small: true },
        );
        remove.addEventListener('click', () => discardPendingEntry(entry.key));
        actions.push(remove);

        return el(
          'article',
          { className: 'adm-batch-item' },
          el(
            'div',
            { className: 'adm-batch-item__main' },
            el('span', {
              className: `adm-pill ${
                entry.action === 'delete'
                  ? 'adm-pill--draft'
                  : 'adm-pill--accent'
              }`,
              text: badge,
            }),
            el('strong', { text: title }),
            el('code', { text: entry.path }),
          ),
          el('div', { className: 'adm-batch-item__actions' }, ...actions),
        );
      }),
    ),
  );
}

function commitPendingBatch(): void {
  if (state.busy) {
    return;
  }

  if (state.editor?.dirty) {
    showNotice(
      '当前编辑器还有未加入待提交队列的修改。请先点击“加入待提交”，或返回列表放弃修改。',
      'error',
    );
    return;
  }

  if (
    state.profileDirty &&
    !window.confirm(
      '个人资料还有未保存修改，本次统一提交不会包含个人资料。继续提交其他内容吗？',
    )
  ) {
    return;
  }

  const entries = [...state.pendingEntries];

  if (entries.length === 0) {
    showNotice('待提交队列为空。', 'info');
    return;
  }

  if (!window.confirm(buildBatchConfirmation(entries))) {
    return;
  }

  void perform('正在统一提交待处理内容…', async () => {
    const app = requireAppState();
    const changes = collectBatchChanges(entries);
    const hiddenUpdate = buildGithubProjectsHiddenUpdate(
      app.repo.files.get(GITHUB_PROJECTS_HIDDEN_PATH)?.content,
      entries,
    );

    if (hiddenUpdate) {
      changes.push({
        action: 'put',
        path: GITHUB_PROJECTS_HIDDEN_PATH,
        content: hiddenUpdate,
        expectedSha: app.client.getBlobSha(GITHUB_PROJECTS_HIDDEN_PATH),
      });
    }

    const result = await app.client.commit(
      changes,
      buildBatchCommitMessage(entries),
    );
    state.pendingEntries = [];
    handleCommitSuccess(
      result,
      `已统一提交 ${entries.length} 项内容修改。GitHub Actions 完成后会自动上线。`,
      'content',
    );
  });
}

function renderLogin(errorMessage = ''): void {
  if (!root) {
    return;
  }

  workspace = null;
  clearNotice();
  const error = el('p', {
    className: 'adm-login-error',
    attrs: { role: 'alert' },
    text: errorMessage,
  });
  error.hidden = !errorMessage;
  const submit = actionButton('连接 GitHub 仓库', 'primary', { type: 'submit' });
  const repoInput = textInput('wangpeng822/personal-blog', {
    placeholder: 'wangpeng822/personal-blog',
    autocomplete: 'off',
  });
  const branchInput = textInput('main', {
    placeholder: 'main（留空则使用默认分支）',
    autocomplete: 'off',
  });
  const tokenInput = textInput('', {
    type: 'password',
    placeholder: 'github_pat_••••••••••••••••',
    autocomplete: 'off',
  });
  tokenInput.setAttribute('autocorrect', 'off');
  tokenInput.setAttribute('data-1p-ignore', 'true');
  tokenInput.setAttribute('data-lpignore', 'true');
  tokenInput.setAttribute('aria-describedby', 'token-security-note');
  let pendingToken = '';

  const form = el(
    'form',
    { className: 'adm-login-form' },
    field('Fine-grained personal access token', tokenInput, {
      hint: '令牌只保存在当前页面的 JavaScript 内存中；刷新或关闭页面立即失效，不会写入浏览器存储。',
    }),
    el(
      'p',
      { className: 'adm-security-note', attrs: { id: 'token-security-note' } },
      '所需权限仅有两项：目标仓库的 Contents: Read and write；Metadata: Read（GitHub 自动附带）。建议设置较短的有效期。',
    ),
    el(
      'div',
      { className: 'adm-form-grid adm-form-grid--two' },
      field('GitHub 仓库', repoInput, {
        hint: '格式为 owner/repository。请确认该仓库已包含当前版本的博客代码。',
      }),
      field('分支', branchInput, {
        hint: '默认 main；留空时自动读取仓库的默认分支。',
      }),
    ),
    error,
    submit,
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (submit.disabled) {
      return;
    }

    const submittedToken = tokenInput.value || pendingToken;
    pendingToken = '';
    tokenInput.value = '';
    error.hidden = true;
    submit.disabled = true;
    const originalLabel = submit.textContent ?? '连接 GitHub 仓库';
    submit.textContent = '正在验证并读取仓库…';

    void (async () => {
      try {
        const credentials = validateConnectionInput({
          token: submittedToken,
          repo: repoInput.value,
          branch: branchInput.value,
        });
        const client = new GitHubClient({
          token: credentials.token,
          owner: credentials.owner,
          repo: credentials.repo,
          branch: credentials.branch,
        });
        const repo = await client.connect();
        const hydrated = normalizeLoadedData(repo.files);
        await activateSession(client, repo, hydrated);
      } catch (errorObject) {
        tokenInput.value = '';
        error.textContent = getErrorMessage(errorObject);
        error.hidden = false;
        submit.disabled = false;
        submit.textContent = originalLabel;
      }
    })();
  });

  tokenInput.addEventListener('input', () => {
    pendingToken = tokenInput.value;
  });

  const tokenLink = el('a', {
    text: '创建 Fine-grained token ↗',
    attrs: {
      href: 'https://github.com/settings/personal-access-tokens/new',
      target: '_blank',
      rel: 'noopener noreferrer',
    },
  });
  const repoLink = el('a', {
    text: '在 GitHub 创建仓库 ↗',
    attrs: {
      href: 'https://github.com/new?name=personal-blog',
      target: '_blank',
      rel: 'noopener noreferrer',
    },
  });

  root.replaceChildren(
    el(
      'main',
      { className: 'adm-login' },
      el(
        'section',
        { className: 'adm-login-hero' },
        el(
          'a',
          { className: 'adm-brand adm-brand--light', attrs: { href: withBase('/') } },
          el('span', { className: 'adm-brand__mark', text: 'B/' }),
          el('span', { className: 'adm-brand__text', text: 'STUDIO' }),
        ),
        el('p', { className: 'adm-kicker', text: 'CONTENT CONTROL ROOM' }),
        el('h1', {}, '一个后台，', el('br'), el('span', { text: '统一管理整个博客。' })),
        el(
          'p',
          { className: 'adm-login-hero__lead' },
          '个人资料、关于页和头像保存后立即提交；文章、项目与书籍的修改会先进入待提交队列，最后统一作为一次 Git commit 原子提交，再由 GitHub Actions 自动部署。',
        ),
        el(
          'ul',
          { className: 'adm-security-list' },
          el('li', {}, el('strong', { text: '无数据库、无服务器登录' }), '静态页面直接连接 GitHub API，不增加运维成本。'),
          el('li', {}, el('strong', { text: '最小权限令牌' }), '只访问一个仓库，只授予 Contents 读写权限。'),
          el('li', {}, el('strong', { text: '令牌不落盘' }), '不写入 localStorage、sessionStorage、Cookie 或网址；刷新即退出。'),
          el('li', {}, el('strong', { text: '提交可审计、可回滚' }), '单次保存或统一提交只产生一个 commit，可在 GitHub 历史中完整撤销。'),
        ),
        el('div', { className: 'adm-login-links' }, tokenLink, repoLink),
      ),
      el(
        'section',
        { className: 'adm-login-panel' },
        el(
          'div',
          { className: 'adm-login-card' },
          el('p', { className: 'adm-card__eyebrow', text: 'SECURE UNLOCK' }),
          el('h2', { text: '连接你的 GitHub 仓库' }),
          el(
            'p',
            { className: 'adm-login-card__description' },
            '推荐先在 GitHub 创建并推送本博客仓库。首次推送后，线上 /admin/ 才能读取并管理内容。',
          ),
          form,
          el(
            'a',
            { className: 'adm-back-link', text: '← 返回博客首页', attrs: { href: withBase('/') } },
          ),
        ),
      ),
    ),
  );
  tokenInput.focus();
}

async function activateSession(
  client: GitHubClient,
  repo: NonNullable<AppState['repo']>,
  hydrated: HydratedState,
): Promise<void> {
  clearPreviewOverrides();
  discardAllStagedImages();
  state.client = client;
  state.repo = repo;
  state.activeTab = 'profile';
  state.editor = null;
  state.pendingEntries = [];
  state.profileDirty = false;
  state.postsQuery = '';
  state.postsStatus = 'all';
  state.projectsQuery = '';
  state.projectsStatus = 'all';
  state.booksQuery = '';
  state.booksStatus = 'all';
  applyHydratedData(hydrated, false);
  state.aboutOriginal = {
    title: hydrated.about.data.title,
    body: hydrated.about.body,
  };
  renderShell();
  renderActiveTab();
  showNotice(
    `已连接 ${repo.owner}/${repo.repo} 的 ${repo.branch} 分支。当前登录 GitHub 账号：${repo.viewerLogin}。`,
    'success',
  );
}

function renderShell(): void {
  if (!root || !state.repo) {
    return;
  }

  const repo = state.repo;
  loader = el(
    'div',
    { className: 'adm-loader', attrs: { role: 'status', 'aria-live': 'polite' } },
    el('span', { className: 'adm-loader__bar', attrs: { 'aria-hidden': 'true' } }),
    el('span', { className: 'adm-loader__text', text: '正在处理…' }),
  );
  loader.hidden = true;

  const siteLink = el('a', {
    className: 'adm-btn adm-btn--ghost',
    text: '查看站点 ↗',
    attrs: { href: withBase('/'), target: '_blank', rel: 'noopener noreferrer' },
  });
  const refreshButton = actionButton('刷新仓库', 'ghost', { icon: '↻' });
  refreshButton.classList.add('js-admin-action');
  refreshButton.addEventListener('click', () => {
    if (
      hasUnsavedWork() &&
      !window.confirm('刷新会丢弃尚未提交的修改和待上传文件，确定继续吗？')
    ) {
      return;
    }

    void perform('正在读取最新仓库内容…', async () => {
      const current = requireAppState();
      const freshRepo = await current.client.connect();
      const hydrated = normalizeLoadedData(freshRepo.files);
      clearPreviewOverrides();
      discardAllStagedImages();
      state.repo = freshRepo;
      state.editor = null;
      state.pendingEntries = [];
      state.profileDirty = false;
      applyHydratedData(hydrated, false);
      state.aboutOriginal = {
        title: hydrated.about.data.title,
        body: hydrated.about.body,
      };
      renderActiveTab();
      updateShellMeta();
      showNotice(`已读取 ${freshRepo.branch} 分支的最新内容。`, 'success');
    });
  });

  const logoutButton = actionButton('退出', 'ghost', { icon: '↪' });
  logoutButton.classList.add('js-admin-action');
  logoutButton.addEventListener('click', () => {
    if (
      hasUnsavedWork() &&
      !window.confirm('退出会清除内存中的令牌并丢弃未提交修改，确定继续吗？')
    ) {
      return;
    }

    logout();
  });

  dirtyBadge = el('span', {
    className: 'adm-dirty-badge',
    text: '有未提交修改',
  });
  dirtyBadge.hidden = !hasUnsavedWork();
  pendingButton = actionButton('统一提交', 'primary', { icon: '↑' });
  pendingButton.classList.add('js-admin-action', 'adm-batch-submit');
  pendingButton.hidden = state.pendingEntries.length === 0;
  pendingButton.addEventListener('click', commitPendingBatch);

  const topbar = el(
    'header',
    { className: 'adm-topbar' },
    el(
      'div',
      { className: 'adm-topbar__brand' },
      el('span', { className: 'adm-brand__mark', text: 'B/' }),
      el('span', { className: 'adm-brand__text', text: 'STUDIO' }),
      el(
        'div',
        { className: 'adm-topbar__title' },
        el('strong', { text: '内容工作台' }),
        el('span', {
          attrs: { id: 'admin-repo-label' },
          text: `${repo.owner}/${repo.repo} · ${repo.branch} · ${repo.headSha.slice(0, 7)}`,
        }),
      ),
    ),
    el(
      'div',
      { className: 'adm-topbar__actions' },
      pendingButton,
      dirtyBadge,
      siteLink,
      refreshButton,
      logoutButton,
    ),
  );

  const navItems: Array<{ tab: AdminTab; label: string; note: string; icon: string }> = [
    { tab: 'profile', label: '个人资料', note: '资料 · 关于页 · 头像', icon: '01' },
    { tab: 'posts', label: '文章', note: 'Markdown / MDX', icon: '02' },
    { tab: 'projects', label: '开源与项目', note: '作品集内容', icon: '03' },
    { tab: 'books', label: '书籍', note: 'PDF 与在线阅读', icon: '04' },
  ];
  const sidebar = el(
    'aside',
    { className: 'adm-sidebar' },
    el(
      'nav',
      { className: 'adm-nav', attrs: { 'aria-label': '后台功能' } },
      ...navItems.map((item) => {
        const button = el(
          'button',
          {
            className: 'adm-nav__item',
            attrs: { type: 'button', 'data-admin-tab': item.tab },
          },
          el('span', { className: 'adm-nav__index', text: item.icon }),
          el(
            'span',
            { className: 'adm-nav__copy' },
            el('strong', { text: item.label }),
            el('small', { text: item.note }),
          ),
          item.tab === 'posts'
            ? el('span', { className: 'adm-nav__count', text: String(state.posts.length), attrs: { id: 'nav-post-count' } })
            : item.tab === 'projects'
              ? el('span', { className: 'adm-nav__count', text: String(state.projects.length), attrs: { id: 'nav-project-count' } })
              : item.tab === 'books'
                ? el('span', { className: 'adm-nav__count', text: String(state.books.length), attrs: { id: 'nav-book-count' } })
              : el('span', { className: 'adm-nav__arrow', text: '→', attrs: { 'aria-hidden': 'true' } }),
        );
        button.addEventListener('click', () => switchTab(item.tab));
        return button;
      }),
    ),
    el(
      'div',
      { className: 'adm-side-card' },
      el('span', { className: 'adm-side-card__dot', attrs: { 'aria-hidden': 'true' } }),
      el('strong', { text: `@${repo.viewerLogin} 已连接` }),
      el('p', { text: '令牌仅存在当前页面内存；刷新或退出后需要重新输入。' }),
      el(
        'a',
        { text: '打开 GitHub 仓库 ↗', attrs: { href: repo.htmlUrl, target: '_blank', rel: 'noopener noreferrer' } },
      ),
    ),
  );

  workspace = el('main', {
    className: 'adm-workspace',
    attrs: { id: 'admin-workspace', tabindex: '-1' },
  });
  notice = el('aside', {
    className: 'adm-notice',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  notice.hidden = true;

  root.replaceChildren(
    loader,
    topbar,
    el('div', { className: 'adm-layout' }, sidebar, workspace),
    notice,
  );
  updateShellMeta();
}

function logout(): void {
  clearNotice();
  clearPreviewOverrides();
  discardAllStagedImages();
  state.client = null;
  state.repo = null;
  state.profile = null;
  state.about = null;
  state.profileExtra = {};
  state.profileOriginal = '';
  state.profileDirty = false;
  state.posts = [];
  state.projects = [];
  state.books = [];
  state.editor = null;
  state.pendingEntries = [];
  state.busy = false;
  pendingButton = null;
  renderLogin();
}

function switchTab(tab: AdminTab): void {
  if (state.busy || state.activeTab === tab) {
    return;
  }

  if (state.editor?.dirty) {
    if (!window.confirm('切换页面会丢弃当前编辑器中尚未提交的修改，确定继续吗？')) {
      return;
    }
  }

  if (state.editor) {
    discardContentStaging();
    state.editor = null;
  }

  state.activeTab = tab;
  renderActiveTab();
}

function renderActiveTab(): void {
  if (!workspace) {
    return;
  }

  updateShellMeta();

  if (state.activeTab === 'profile') {
    renderProfileView(workspace);
  } else if (state.activeTab === 'posts') {
    if (state.editor?.kind === 'post') {
      renderPostEditor(workspace, state.editor);
    } else {
      renderPostsView(workspace);
    }
  } else if (state.activeTab === 'projects') {
    if (state.editor?.kind === 'project') {
      renderProjectEditor(workspace, state.editor);
    } else {
      renderProjectsView(workspace);
    }
  } else if (state.editor?.kind === 'book') {
    renderBookEditor(workspace, state.editor);
  } else {
    renderBooksView(workspace);
  }
}

function pageHeader(
  eyebrow: string,
  title: string,
  description: string,
  actions: Node[] = [],
): HTMLElement {
  return el(
    'header',
    { className: 'adm-page-head' },
    el(
      'div',
      { className: 'adm-page-head__copy' },
      el('p', { className: 'adm-kicker', text: eyebrow }),
      el('h1', { text: title }),
      el('p', { text: description }),
    ),
    actions.length > 0 ? el('div', { className: 'adm-page-head__actions' }, ...actions) : null,
  );
}

function confirmDiscardEditor(editor: ContentEditor): boolean {
  return (
    !editor.dirty ||
    window.confirm('放弃当前尚未提交的修改吗？')
  );
}

function closeEditor(): void {
  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  discardContentStaging();
  state.editor = null;
  renderActiveTab();
  updateDirtyIndicators();
}

function bindProfileText(
  control: HTMLInputElement | HTMLTextAreaElement,
  setter: (value: string) => void,
): void {
  control.addEventListener('input', () => {
    setter(control.value);
    markProfileDirty();
  });
}

async function saveProfile(): Promise<void> {
  const app = requireAppState();

  if (!state.profile || !state.about) {
    throw new Error('个人资料尚未加载。');
  }

  const validatedProfile = validateProfileData(state.profile);
  const validatedAbout = validateAboutData(state.about.data);
  const profileObject = {
    ...state.profileExtra,
    ...validatedProfile,
  };
  const profileJson = `${JSON.stringify(profileObject, null, 2)}\n`;
  const changes: CommitChange[] = [];
  const changedParts: string[] = [];

  if (profileJson !== state.profileOriginal) {
    changes.push({
      action: 'put',
      path: PROFILE_PATH,
      content: profileJson,
      expectedSha: currentSha(PROFILE_PATH),
    });
    changedParts.push('个人资料');
  }

  const aboutChanged =
    validatedAbout.title !== state.aboutOriginal.title ||
    normalizeBodyForComparison(state.about.body) !==
      normalizeBodyForComparison(state.aboutOriginal.body);

  if (aboutChanged) {
    const aboutSource = serializeMarkdownDocument(
      {
        ...state.about.extra,
        ...validatedAbout,
      },
      state.about.body,
    );
    changes.push({
      action: 'put',
      path: ABOUT_PATH,
      content: aboutSource,
      expectedSha: currentSha(ABOUT_PATH),
    });
    changedParts.push('关于页');
  }

  const stagedAvatar = state.stagedImages.get('profile-avatar');

  if (stagedAvatar) {
    if (stagedAvatar.referencePath !== validatedProfile.avatar) {
      discardStagedImage('profile-avatar');
    } else {
      changes.push({
        action: 'put',
        path: stagedAvatar.repositoryPath,
        content: stagedAvatar.bytes,
        expectedSha: null,
      });
      changedParts.push('头像');
    }
  }

  state.profile = validatedProfile;
  state.about.data = validatedAbout;

  if (changes.length === 0) {
    state.profileDirty = false;
    renderActiveTab();
    updateDirtyIndicators();
    showNotice('没有检测到需要提交的修改。', 'info');
    return;
  }

  const result = await app.client.commit(
    changes,
    `content(admin): 更新${changedParts.join('、')}`,
  );
  handleCommitSuccess(
    result,
    `已提交${changedParts.join('、')}。GitHub Actions 完成后会自动上线。`,
    'profile',
  );
}

function renderProfileView(container: HTMLElement): void {
  if (!state.profile || !state.about) {
    container.replaceChildren(
      el('div', { className: 'adm-empty', text: '个人资料尚未加载。' }),
    );
    return;
  }

  const profile = state.profile;
  const about = state.about;
  const form = el('form', { className: 'adm-form' });
  const saveTop = actionButton('提交到 GitHub', 'primary', { icon: '↑' });
  saveTop.addEventListener('click', () => form.requestSubmit());
  const saveBottom = actionButton('提交全部修改', 'primary', { type: 'submit', icon: '↑' });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void perform('正在原子提交个人资料…', saveProfile);
  });

  const basicFields: HTMLElement[] = [];

  const nameInput = textInput(profile.name, {
    placeholder: '你的名字',
    autocomplete: 'name',
  });
  bindProfileText(nameInput, (value) => {
    profile.name = value;
  });
  basicFields.push(field('姓名 / 显示名称', nameInput, {
    hint: '会同步到首页、页脚、关于页与 SEO。',
  }));

  const englishNameInput = textInput(profile.englishName, {
    placeholder: 'English name（可选）',
  });
  bindProfileText(englishNameInput, (value) => {
    profile.englishName = value;
  });
  basicFields.push(field('英文名', englishNameInput, { optional: true }));

  const initialsInput = textInput(profile.initials, {
    placeholder: '例如 LS 或 行星',
  });
  initialsInput.maxLength = 4;
  bindProfileText(initialsInput, (value) => {
    profile.initials = value;
  });
  basicFields.push(field('姓名缩写 / 视觉字标', initialsInput, {
    hint: '用于几何封面与分享图中的大字，建议 1–4 个字符。',
  }));

  const roleInput = textInput(profile.role);
  bindProfileText(roleInput, (value) => {
    profile.role = value;
  });
  basicFields.push(field('身份 / 职业标题', roleInput));

  const locationInput = textInput(profile.location);
  bindProfileText(locationInput, (value) => {
    profile.location = value;
  });
  basicFields.push(field('所在地', locationInput));

  const timezoneInput = textInput(profile.timezone);
  bindProfileText(timezoneInput, (value) => {
    profile.timezone = value;
  });
  basicFields.push(field('时区', timezoneInput));

  const availabilityInput = textInput(profile.availability);
  bindProfileText(availabilityInput, (value) => {
    profile.availability = value;
  });
  basicFields.push(field('当前状态', availabilityInput));

  const sinceInput = textInput(profile.since);
  bindProfileText(sinceInput, (value) => {
    profile.since = value;
  });
  basicFields.push(field('开始写作 / 年份', sinceInput));

  const emailInput = textInput(profile.email, {
    type: 'email',
    autocomplete: 'email',
  });
  bindProfileText(emailInput, (value) => {
    profile.email = value;
  });
  basicFields.push(field('联系邮箱', emailInput));

  const stagedAvatar = state.stagedImages.get('profile-avatar');
  const avatarPreview =
    stagedAvatar?.previewUrl ??
    state.previewOverrides.get(profile.avatar) ??
    withBase(profile.avatar);
  const avatarImage = el('img', {
    className: 'adm-avatar-preview',
    attrs: {
      src: avatarPreview,
      alt: `${profile.name || '用户'}的头像预览`,
      width: '104',
      height: '104',
    },
  });
  const avatarFileInput = el('input', {
    className: 'adm-file-input',
    attrs: {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/avif,image/gif',
      'aria-label': '选择新头像',
    },
  });
  avatarFileInput.addEventListener('change', () => {
    const file = avatarFileInput.files?.[0];

    if (!file) {
      return;
    }

    void perform('正在验证并处理头像…', async () => {
      const staged = await stageImage('profile-avatar', 'avatar', file);
      state.profile!.avatar = staged.referencePath;
      markProfileDirty();
      renderActiveTab();
      showNotice('新头像已加入待提交队列，点击“提交到 GitHub”后才会公开。', 'info');
    });
  });
  const avatarPathInput = textInput(profile.avatar, { readonly: true });
  const avatarUploader = el(
    'div',
    { className: 'adm-avatar-editor' },
    avatarImage,
    el(
      'div',
      { className: 'adm-avatar-editor__body' },
      el(
        'strong',
        { text: stagedAvatar ? `待上传：${stagedAvatar.originalName}` : '个人头像' },
      ),
      el('p', {
        text: '支持 PNG、JPEG、WebP、AVIF、GIF，最大 5 MB。新文件名会自动加随机前缀，不使用 SVG。',
      }),
      el(
        'label',
        { className: 'adm-upload-button' },
        stagedAvatar ? '更换待上传头像' : '选择新头像',
        avatarFileInput,
      ),
      field('头像路径', avatarPathInput, { wide: true }),
    ),
  );

  const basicCard = card(
    '基本信息',
    '这里是全站个人资料的单一数据源。修改姓名后，首页、关于页、页脚和结构化数据会一起更新。',
    [el('div', { className: 'adm-form-grid' }, ...basicFields), avatarUploader],
    { eyebrow: 'PROFILE / 01' },
  );

  const shortBioInput = textArea(profile.shortBio, { rows: 3 });
  bindProfileText(shortBioInput, (value) => {
    profile.shortBio = value;
  });
  const heroBioInput = textArea(profile.heroBio, { rows: 4 });
  bindProfileText(heroBioInput, (value) => {
    profile.heroBio = value;
  });
  const aboutLeadInput = textArea(profile.aboutLead, { rows: 3 });
  bindProfileText(aboutLeadInput, (value) => {
    profile.aboutLead = value;
  });
  const aboutBioInput = textArea(profile.aboutBio, { rows: 3 });
  bindProfileText(aboutBioInput, (value) => {
    profile.aboutBio = value;
  });
  const biosCard = card(
    '首页与个人介绍',
    '用几句话说明你是谁、正在做什么，以及你相信什么。',
    [
      el(
        'div',
        { className: 'adm-form-grid' },
        field('首页短简介', shortBioInput, { wide: true }),
        field('关于页开场简介', heroBioInput, { wide: true }),
        field('首页底部介绍', aboutLeadInput, { wide: true }),
        field('个人理念', aboutBioInput, { wide: true }),
      ),
    ],
    { eyebrow: 'STORY / 02' },
  );

  const skillsInput = textArea(profile.skills.join('\n'), {
    rows: Math.max(5, profile.skills.length + 1),
    placeholder: '每行一项技能',
  });
  skillsInput.addEventListener('input', () => {
    profile.skills = skillsInput.value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    markProfileDirty();
  });
  const skillsCard = card(
    '技能与关注方向',
    '每行填写一项，最多 20 项。',
    [field('技能标签', skillsInput, { wide: true })],
    { eyebrow: 'TOOLBOX / 03' },
  );

  const focusRows = profile.focus.map((item, index) => {
    const labelInput = textInput(item.label, { placeholder: '标题，例如 正在构建' });
    labelInput.addEventListener('input', () => {
      item.label = labelInput.value;
      markProfileDirty();
    });
    const valueInput = textInput(item.value, { placeholder: '一两句话说明' });
    valueInput.addEventListener('input', () => {
      item.value = valueInput.value;
      markProfileDirty();
    });
    const remove = actionButton('移除', 'danger', { small: true });
    remove.addEventListener('click', () => {
      profile.focus.splice(index, 1);
      markProfileDirty();
      renderActiveTab();
    });
    return el(
      'div',
      { className: 'adm-repeater-row adm-repeater-row--focus' },
      field('标题', labelInput),
      field('内容', valueInput),
      el('div', { className: 'adm-repeater-row__action' }, remove),
    );
  });
  const addFocus = actionButton('添加近况卡片', 'secondary', { icon: '+' });
  addFocus.addEventListener('click', () => {
    profile.focus.push({ label: '', value: '' } satisfies FocusItem);
    markProfileDirty();
    renderActiveTab();
  });
  const focusCard = card(
    '近况卡片',
    '关于页顶部的 1–6 张状态卡片，可以写“正在构建 / 正在学习 / 工作之外”。',
    [
      el('div', { className: 'adm-repeater' }, ...focusRows),
      el('div', { className: 'adm-repeater-add' }, addFocus),
    ],
    { eyebrow: 'NOW / 04' },
  );

  const timelineRows = profile.timeline.map((item, index) => {
    const periodInput = textInput(item.period, { placeholder: '2025 — 现在' });
    const titleInput = textInput(item.title, { placeholder: '职位或身份' });
    const organizationInput = textInput(item.organization, { placeholder: '组织 / 团队' });
    const descriptionInput = textArea(item.description, { rows: 2, placeholder: '一两句话描述主要工作' });
    periodInput.addEventListener('input', () => {
      item.period = periodInput.value;
      markProfileDirty();
    });
    titleInput.addEventListener('input', () => {
      item.title = titleInput.value;
      markProfileDirty();
    });
    organizationInput.addEventListener('input', () => {
      item.organization = organizationInput.value;
      markProfileDirty();
    });
    descriptionInput.addEventListener('input', () => {
      item.description = descriptionInput.value;
      markProfileDirty();
    });
    const remove = actionButton('移除', 'danger', { small: true });
    remove.addEventListener('click', () => {
      profile.timeline.splice(index, 1);
      markProfileDirty();
      renderActiveTab();
    });
    return el(
      'div',
      { className: 'adm-repeater-row adm-repeater-row--timeline' },
      el(
        'div',
        { className: 'adm-form-grid adm-form-grid--three' },
        field('时间', periodInput),
        field('职位 / 身份', titleInput),
        field('组织', organizationInput),
      ),
      field('经历描述', descriptionInput, { wide: true }),
      el('div', { className: 'adm-repeater-row__action' }, remove),
    );
  });
  const addTimeline = actionButton('添加经历', 'secondary', { icon: '+' });
  addTimeline.addEventListener('click', () => {
    profile.timeline.push({
      period: '',
      title: '',
      organization: '',
      description: '',
    } satisfies TimelineItem);
    markProfileDirty();
    renderActiveTab();
  });
  const timelineCard = card(
    '经历与路径',
    '关于页下方的时间线，最多 10 项。',
    [
      el('div', { className: 'adm-repeater' }, ...timelineRows),
      el('div', { className: 'adm-repeater-add' }, addTimeline),
    ],
    { eyebrow: 'TIMELINE / 05' },
  );

  const socialRows = profile.socials.map((item, index) => {
    const labelInput = textInput(item.label, { placeholder: 'GitHub' });
    const urlInput = textInput(item.url, { placeholder: 'https://github.com/wangpeng822' });
    const handleInput = textInput(item.handle, { placeholder: '@handle' });
    const iconSelect = selectInput(item.icon, SOCIAL_ICON_OPTIONS);
    labelInput.addEventListener('input', () => {
      item.label = labelInput.value;
      markProfileDirty();
    });
    urlInput.addEventListener('input', () => {
      item.url = urlInput.value;
      markProfileDirty();
    });
    handleInput.addEventListener('input', () => {
      item.handle = handleInput.value;
      markProfileDirty();
    });
    iconSelect.addEventListener('change', () => {
      item.icon = iconSelect.value as SocialIcon;
      markProfileDirty();
    });
    const remove = actionButton('移除', 'danger', { small: true });
    remove.addEventListener('click', () => {
      profile.socials.splice(index, 1);
      markProfileDirty();
      renderActiveTab();
    });
    return el(
      'div',
      { className: 'adm-repeater-row adm-repeater-row--social' },
      el(
        'div',
        { className: 'adm-form-grid adm-form-grid--two' },
        field('显示名称', labelInput),
        field('图标', iconSelect),
        field('链接地址', urlInput),
        field('账号 / 说明', handleInput),
      ),
      el('div', { className: 'adm-repeater-row__action' }, remove),
    );
  });
  const addSocial = actionButton('添加社交链接', 'secondary', { icon: '+' });
  addSocial.addEventListener('click', () => {
    profile.socials.push({
      label: 'GitHub',
      url: 'https://github.com/',
      icon: 'github',
      handle: '',
    });
    markProfileDirty();
    renderActiveTab();
  });
  const socialsCard = card(
    '社交链接',
    '链接必须以 https://、http:// 或 mailto: 开头；最多 8 项。',
    [
      el('div', { className: 'adm-repeater' }, ...socialRows),
      el('div', { className: 'adm-repeater-add' }, addSocial),
    ],
    { eyebrow: 'ELSEWHERE / 06' },
  );

  const aboutTitleInput = textInput(about.data.title, { placeholder: '关于我' });
  aboutTitleInput.addEventListener('input', () => {
    about.data.title = aboutTitleInput.value;
    markProfileDirty();
  });
  const aboutBodyInput = textArea(about.body, {
    rows: 20,
    placeholder: '支持 Markdown 与 MDX 正文……',
    className: 'adm-code-textarea',
  });
  aboutBodyInput.addEventListener('input', () => {
    about.body = aboutBodyInput.value;
    markProfileDirty();
  });
  const aboutCard = card(
    '关于页正文',
    '这里编辑 src/content/about/about.mdx 的标题与 Markdown/MDX 正文。资料卡、时间线与社交链接来自上面的个人资料。',
    [
      el(
        'div',
        { className: 'adm-form-grid' },
        field('页面标题', aboutTitleInput, { wide: true }),
        field('正文（Markdown / MDX）', aboutBodyInput, {
          wide: true,
          hint: '正文不会作为 HTML 注入后台，只按纯文本编辑；保存后由 Astro 安全渲染。',
        }),
      ),
    ],
    { eyebrow: 'ABOUT PAGE / 07', className: 'adm-card--wide' },
  );

  form.append(
    basicCard,
    biosCard,
    skillsCard,
    focusCard,
    timelineCard,
    socialsCard,
    aboutCard,
    el(
      'div',
      { className: 'adm-form-footer' },
      el('p', { text: '一次保存会将资料、关于页与待上传头像合并为一个 Git commit。' }),
      el('div', { className: 'adm-form-footer__actions' }, saveBottom),
    ),
  );

  container.replaceChildren(
    el(
      'div',
      { className: 'adm-view' },
      pageHeader(
        'PROFILE & IDENTITY',
        '个人资料',
        '统一修改你的姓名、介绍、社交链接、关于页和头像。',
        [saveTop],
      ),
      form,
    ),
  );
}

function effectiveSlugFromPath(path: string): string {
  return CONTENT_PATH_PATTERN.exec(path)?.[2] ?? '';
}

function effectiveEntrySlug(
  entry:
    | ContentEntry<PostData>
    | ContentEntry<ProjectData>
    | ContentEntry<BookData>,
): string {
  return entry.data.slug?.trim() || effectiveSlugFromPath(entry.path);
}

function githubRepositoryFromExtra(
  extra: ExtraRecord,
): GithubRepositoryBatchReference | null {
  const id = extra.githubRepoId;
  const fullName = extra.githubFullName;

  if (
    extra.githubAutoSync !== true ||
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof fullName !== 'string' ||
    !GITHUB_FULL_NAME_PATTERN.test(fullName)
  ) {
    return null;
  }

  return { id, fullName };
}

function assertSlugAvailable(
  kind: 'post' | 'project' | 'book',
  slug: string,
  excludedPath: string | null = null,
): void {
  if (!state.repo) {
    throw new Error('仓库尚未连接。');
  }

  const entries: Array<
    ContentEntry<PostData> | ContentEntry<ProjectData> | ContentEntry<BookData>
  > =
    kind === 'post'
      ? state.posts
      : kind === 'project'
        ? state.projects
        : state.books;
  const directory =
    kind === 'post'
      ? POSTS_DIRECTORY
      : kind === 'project'
        ? PROJECTS_DIRECTORY
        : BOOKS_DIRECTORY;
  const duplicateEntry = entries.some(
    (entry) =>
      entry.path !== excludedPath && effectiveEntrySlug(entry) === slug,
  );
  const duplicateFile =
    state.repo.files.has(`${directory}/${slug}.md`) ||
    state.repo.files.has(`${directory}/${slug}.mdx`);
  const duplicatePending = state.pendingEntries.some(
    (entry) =>
      entry.kind === kind &&
      entry.path !== excludedPath &&
      (entry.path === `${directory}/${slug}.md` ||
        entry.path === `${directory}/${slug}.mdx`),
  );

  if (duplicateEntry || duplicateFile || duplicatePending) {
    throw new ValidationError([
      {
        field: 'slug',
        message: `slug “${slug}” 已被其他${kind === 'post' ? '文章' : kind === 'project' ? '项目' : '书籍'}占用，请换一个`,
      },
    ]);
  }
}

function createCoverEditor(
  editor: ContentEditor,
  uploadKind: 'post-cover' | 'project-cover' | 'book-cover',
  label: string,
): HTMLElement {
  const staged = state.stagedImages.get('content-cover');
  const isBookCover = uploadKind === 'book-cover';
  const autoPdfCover = isBookCover && isPdfFirstPageCoverPath(editor.data.cover);
  const preview = staged
    ? el('img', {
        className: 'adm-cover-preview__image',
        attrs: {
          src: staged.previewUrl,
          alt: '待上传封面预览',
        },
      })
    : el(
        'div',
        { className: 'adm-cover-preview__placeholder' },
        el('strong', {
          text: editor.data.cover
            ? autoPdfCover
              ? 'PDF 首页自动封面'
              : '已有自定义封面'
            : isBookCover
              ? 'PDF 首页 / 几何封面'
              : '自动几何封面',
        }),
        el('span', {
          text: editor.data.cover
            ? editor.data.cover
            : isBookCover
              ? '未指定封面时，上传 PDF 后会自动截取第一页；没有 PDF 时使用几何封面。'
              : '未设置封面时，站点会根据内容自动生成视觉封面。',
        }),
      );
  const fileInput = el('input', {
    className: 'adm-file-input',
    attrs: {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/avif,image/gif',
      'aria-label': `上传${label}`,
    },
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];

    if (!file) {
      return;
    }

    void perform(`正在验证并处理${label}…`, async () => {
      const uploaded = await stageImage('content-cover', uploadKind, file);
      editor.data.cover = uploaded.referencePath;
      markEditorDirty(editor);
      renderActiveTab();
      showNotice(`${label}已加入待提交队列。`, 'info');
    });
  });
  const clearButton = actionButton('清空封面', 'ghost', { small: true });
  clearButton.addEventListener('click', () => {
    discardStagedImage('content-cover');
    editor.data.cover = undefined;
    markEditorDirty(editor);
    renderActiveTab();
  });

  return el(
    'div',
    { className: 'adm-cover-editor' },
    el('div', { className: 'adm-cover-preview' }, preview),
    el(
      'div',
      { className: 'adm-cover-editor__body' },
      el('strong', { text: staged ? `待上传：${staged.originalName}` : label }),
      el('p', {
        text: isBookCover
          ? '支持 PNG、JPEG、WebP、AVIF、GIF，最大 5 MB。手动上传会覆盖 PDF 首页封面，并与书籍在同一次 commit 中提交。'
          : '支持 PNG、JPEG、WebP、AVIF、GIF，最大 5 MB。图片与内容会在同一次 commit 中上传；不支持 SVG。',
      }),
      el(
        'div',
        { className: 'adm-cover-editor__actions' },
        el(
          'label',
          { className: 'adm-upload-button' },
          staged ? '更换待上传图片' : `选择${label}`,
          fileInput,
        ),
        clearButton,
      ),
    ),
  );
}

function makeEditorShell(
  container: HTMLElement,
  options: {
    eyebrow: string;
    title: string;
    description: string;
    backToList: () => void;
    saveAction: () => Promise<void>;
    busyLabel: string;
    saveLabel: string;
    form: HTMLFormElement;
  },
): void {
  const back = actionButton('返回列表', 'ghost', { icon: '←' });
  back.addEventListener('click', options.backToList);
  const saveTop = actionButton(options.saveLabel, 'primary', { icon: '↑' });
  saveTop.addEventListener('click', () => options.form.requestSubmit());
  const saveBottom = actionButton(options.saveLabel, 'primary', {
    type: 'submit',
    icon: '↑',
  });
  options.form.addEventListener('submit', (event) => {
    event.preventDefault();
    void perform(options.busyLabel, options.saveAction);
  });
  options.form.append(
    el(
      'div',
      { className: 'adm-form-footer' },
      el('p', {
        text: '这里只把修改加入待提交队列，不会立即写入 GitHub；可继续编辑其他内容，最后点击顶部“统一提交”。统一提交时会重新检查文件 SHA。',
      }),
      el('div', { className: 'adm-form-footer__actions' }, saveBottom),
    ),
  );
  container.replaceChildren(
    el(
      'div',
      { className: 'adm-view' },
      pageHeader(options.eyebrow, options.title, options.description, [
        back,
        saveTop,
      ]),
      options.form,
    ),
  );
}

function openNewPostEditor(): void {
  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  discardContentStaging();
  const data: PostData = {
    title: '',
    description: '',
    pubDate: todayString(),
    tags: [],
    featured: false,
    draft: true,
  };
  state.editor = {
    kind: 'post',
    mode: 'new',
    originalPath: null,
    originalSource: '',
    slug: '',
    slugTouched: false,
    data,
    body: '',
    extra: {},
    dirty: false,
  };
  renderActiveTab();
}

function openPostEditor(entry: ContentEntry<PostData>): void {
  const pending = findBatchPut(state.pendingEntries, 'post', entry.path);

  if (pending) {
    openPendingEntry(pending);
    return;
  }

  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  discardContentStaging();
  state.editor = {
    kind: 'post',
    mode: 'edit',
    originalPath: entry.path,
    originalSource: entry.source,
    slug: effectiveEntrySlug(entry),
    slugTouched: true,
    data: clone(entry.data),
    body: entry.body,
    extra: clone(entry.extra),
    dirty: false,
  };
  renderActiveTab();
}

async function savePostEditor(): Promise<void> {
  const editor = state.editor;

  if (!editor || editor.kind !== 'post') {
    throw new Error('文章编辑器状态已失效。');
  }

  const validated = validatePostData(editor.data);
  editor.data = validated;
  let path: string;
  let expectedSha: string | null = null;

  if (editor.mode === 'new') {
    const slug = editor.slug.trim().toLowerCase();

    if (!isValidSlug(slug)) {
      throw new ValidationError([
        {
          field: 'slug',
          message: 'slug 只能包含小写英文字母、数字与连字符，例如 my-new-article',
        },
      ]);
    }

    const pendingPath = editor.pendingKey
      ? state.pendingEntries.find((entry) => entry.key === editor.pendingKey)
          ?.path ?? null
      : null;
    assertSlugAvailable('post', slug, pendingPath);
    editor.slug = slug;
    path = `${POSTS_DIRECTORY}/${slug}.mdx`;
  } else {
    if (!editor.originalPath) {
      throw new Error('缺少原始文章路径。');
    }

    path = editor.originalPath;
    expectedSha = currentSha(path);

    if (!expectedSha) {
      throw new Error('原文章文件已不存在，请刷新仓库后重试。');
    }
  }

  const source = serializeMarkdownDocument(
    { ...editor.extra, ...validated },
    editor.body,
  );
  const changes: CommitChange[] = [];

  if (editor.mode === 'new' || source !== editor.originalSource) {
    changes.push({
      action: 'put',
      path,
      content: source,
      expectedSha,
    });
  }

  const staged = state.stagedImages.get('content-cover');

  if (staged) {
    if (validated.cover === staged.referencePath) {
      changes.push({
        action: 'put',
        path: staged.repositoryPath,
        content: staged.bytes,
        expectedSha: null,
      });
    } else {
      discardStagedImage('content-cover');
    }
  }

  if (changes.length === 0) {
    finishEditorWithoutChanges(editor);
    return;
  }

  stageContentEditor(editor, {
    path,
    changes,
    title: validated.title,
    draft: validated.draft,
    noun: '文章',
  });
}

function renderPostEditor(container: HTMLElement, editor: PostEditor): void {
  const form = el('form', { className: 'adm-form' });
  const data = editor.data;

  const titleInput = textInput(data.title, {
    placeholder: '输入文章标题',
  });
  titleInput.addEventListener('input', () => {
    data.title = titleInput.value;
    markEditorDirty(editor);

    if (editor.mode === 'new' && !editor.slugTouched) {
      const suggested = titleInput.value.trim()
        ? suggestAsciiSlug(titleInput.value, 'post', todayString())
        : '';
      editor.slug = suggested;
      const slugControl = form.querySelector<HTMLInputElement>('#post-slug-input');

      if (slugControl) {
        slugControl.value = suggested;
      }
    }
  });

  const slugInput = textInput(editor.slug, {
    placeholder: 'my-new-article',
    readonly: editor.mode === 'edit',
  });
  slugInput.id = 'post-slug-input';
  slugInput.addEventListener('input', () => {
    editor.slug = slugInput.value;
    editor.slugTouched = true;
    markEditorDirty(editor);
  });

  const descriptionInput = textArea(data.description, {
    rows: 3,
    placeholder: '用 10–240 个字符概括文章内容，用于列表、搜索与 SEO。',
  });
  descriptionInput.addEventListener('input', () => {
    data.description = descriptionInput.value;
    markEditorDirty(editor);
  });

  const pubDateInput = textInput(data.pubDate, { type: 'date' });
  pubDateInput.addEventListener('input', () => {
    data.pubDate = pubDateInput.value;
    markEditorDirty(editor);
  });
  const updatedDateInput = textInput(data.updatedDate ?? '', { type: 'date' });
  updatedDateInput.addEventListener('input', () => {
    data.updatedDate = updatedDateInput.value || undefined;
    markEditorDirty(editor);
  });

  const tagsInput = textInput(data.tags.join(', '), {
    placeholder: 'Architecture, TypeScript, Local-first',
  });
  tagsInput.addEventListener('input', () => {
    data.tags = parseListInput(tagsInput.value);
    markEditorDirty(editor);
  });

  const featuredInput = el('input', { attrs: { type: 'checkbox' } });
  featuredInput.checked = data.featured;
  featuredInput.addEventListener('change', () => {
    data.featured = featuredInput.checked;
    markEditorDirty(editor);
  });
  const draftInput = el('input', { attrs: { type: 'checkbox' } });
  draftInput.checked = data.draft;
  draftInput.addEventListener('change', () => {
    data.draft = draftInput.checked;
    markEditorDirty(editor);
  });

  const coverInput = textInput(data.cover ?? '', {
    placeholder: '../../assets/posts/your-cover.webp',
  });
  coverInput.addEventListener('input', () => {
    const value = coverInput.value.trim();
    data.cover = value || undefined;
    const staged = state.stagedImages.get('content-cover');

    if (staged && staged.referencePath !== value) {
      discardStagedImage('content-cover');
    }

    markEditorDirty(editor);
  });

  const metaCard = card(
    '文章信息',
    '带 * 的字段必须通过站点 Schema 校验；编辑已有文章时文件名与 URL slug 保持不变。',
    [
      el(
        'div',
        { className: 'adm-form-grid' },
        field('文章标题', titleInput, { wide: true }),
        field(
          editor.mode === 'new' ? 'URL slug / 文件名' : 'URL slug（编辑时固定）',
          slugInput,
          {
            hint:
              editor.mode === 'new'
                ? '只允许小写英文字母、数字与连字符；新文件会保存为 <slug>.mdx。'
                : '为避免公开链接失效，已有文章不允许在后台改动 slug 或文件名。',
          },
        ),
        field('发布日期', pubDateInput),
        field('更新日期', updatedDateInput, { optional: true }),
        field('标签', tagsInput, {
          wide: true,
          hint: '使用逗号分隔，1–5 个且不能重复。',
        }),
        field('摘要', descriptionInput, { wide: true }),
        el(
          'div',
          { className: 'adm-check-row adm-field--wide' },
          checkField('设为精选', featuredInput, '在文章列表等位置显示精选标记。'),
          checkField('保存为草稿', draftInput, '草稿不会进入生产页面、搜索、RSS 或 sitemap。'),
        ),
      ),
    ],
    { eyebrow: 'POST META / 01' },
  );

  const coverField = field('封面相对路径', coverInput, {
    wide: true,
    hint: '可留空使用自动几何封面。上传新图片会自动填写此路径。',
  });
  const coverCard = card(
    '文章封面',
    '上传的图片会写入 src/assets/posts/，不覆盖旧文件。',
    [coverField, createCoverEditor(editor, 'post-cover', '文章封面')],
    { eyebrow: 'COVER / 02' },
  );

  const bodyInput = textArea(editor.body, {
    rows: 24,
    placeholder: '## 从这里开始\n\n支持 Markdown 与 MDX 正文……',
    className: 'adm-code-textarea',
  });
  bodyInput.addEventListener('input', () => {
    editor.body = bodyInput.value;
    markEditorDirty(editor);
  });
  const bodyCard = card(
    '正文',
    '纯 Markdown / MDX 文本编辑区。支持标题、列表、表格、代码块与已有 MDX 组件。',
    [field('文章正文', bodyInput, { wide: true })],
    { eyebrow: 'CONTENT / 03', className: 'adm-card--wide' },
  );

  form.append(metaCard, coverCard, bodyCard);
  makeEditorShell(container, {
    eyebrow: editor.mode === 'new' ? 'NEW POST' : 'EDIT POST',
    title: editor.mode === 'new' ? '新建文章' : `编辑：${data.title || '未命名文章'}`,
    description:
      editor.mode === 'new'
        ? '新文章默认保存为草稿；先加入待提交队列，可继续编辑其他内容，最后统一提交。'
        : `文件：${editor.originalPath}`,
    backToList: closeEditor,
    saveAction: savePostEditor,
    busyLabel: '正在加入待提交队列…',
    saveLabel: '加入待提交',
    form,
  });
}

function isBookPdfReferenced(
  pdfPath: string,
  excludedBookPath: string,
): boolean {
  if (
    state.books.some(
      (book) =>
        book.path !== excludedBookPath && book.data.pdf === pdfPath,
    )
  ) {
    return true;
  }

  return state.pendingEntries.some(
    (entry) =>
      entry.kind === 'book' &&
      entry.action === 'put' &&
      entry.path !== excludedBookPath &&
      (entry.data as BookData).pdf === pdfPath,
  );
}

function applyProjectDraftToPendingEntry(
  pending: PendingBatchEntry,
  targetDraft: boolean,
): PendingBatchEntry {
  let updated = false;
  const changes = pending.changes.map((change) => {
    if (
      !updated &&
      change.action === 'put' &&
      change.path === pending.path &&
      typeof change.content === 'string'
    ) {
      updated = true;
      return {
        ...change,
        content: setProjectDraftInSource(change.content, targetDraft),
      };
    }

    return change;
  });

  if (!updated) {
    throw new Error(
      '待提交队列中的项目内容无法切换显示状态，请先移出队列后重试。',
    );
  }

  return {
    ...pending,
    changes,
    data: { ...clone(pending.data as ProjectData), draft: targetDraft },
    draft: targetDraft,
  };
}

function pendingProjectMatchesOriginal(
  pending: PendingBatchEntry,
  entry: ContentEntry<ProjectData>,
): boolean {
  return (
    pending.action === 'put' &&
    pending.mode === 'edit' &&
    pending.path === entry.path &&
    pending.changes.length === 1 &&
    pending.changes[0]?.action === 'put' &&
    pending.changes[0].path === entry.path &&
    pending.body === entry.body &&
    JSON.stringify(pending.data) === JSON.stringify(entry.data) &&
    JSON.stringify(pending.extra) === JSON.stringify(entry.extra)
  );
}

function toggleGithubProjectVisibility(entry: ContentEntry<ProjectData>): void {
  if (state.busy) {
    return;
  }

  const key = batchEntryKey('project', entry.path);
  const pending = state.pendingEntries.find((item) => item.key === key);

  if (pending?.action === 'delete') {
    showNotice(
      '该项目已在待删除队列中。请先取消删除，再切换隐藏或显示。',
      'error',
    );
    return;
  }

  const targetDraft = !(pending ? pending.draft : entry.data.draft);

  try {
    let nextEntry: PendingBatchEntry;

    if (pending) {
      nextEntry = applyProjectDraftToPendingEntry(pending, targetDraft);
    } else {
      const expectedSha = currentSha(entry.path);

      if (!expectedSha) {
        throw new Error('项目文件已不存在，请刷新仓库后重试。');
      }

      nextEntry = {
        key,
        kind: 'project',
        action: 'put',
        path: entry.path,
        title: entry.data.title,
        changes: [
          {
            action: 'put',
            path: entry.path,
            content: setProjectDraftInSource(entry.source, targetDraft),
            expectedSha,
          },
        ],
        mode: 'edit',
        originalPath: entry.path,
        originalSource: entry.source,
        slug: effectiveEntrySlug(entry),
        slugTouched: true,
        data: { ...clone(entry.data), draft: targetDraft },
        body: entry.body,
        extra: clone(entry.extra),
        draft: targetDraft,
        githubRepository: githubRepositoryFromExtra(entry.extra) ?? undefined,
      };
    }

    const visibilityAction: BatchVisibilityAction | undefined =
      nextEntry.draft === entry.data.draft
        ? undefined
        : nextEntry.draft
          ? 'hide'
          : 'show';

    if (visibilityAction) {
      nextEntry.visibilityAction = visibilityAction;
    } else {
      delete nextEntry.visibilityAction;
    }

    if (pendingProjectMatchesOriginal(nextEntry, entry)) {
      state.pendingEntries = removeBatchEntry(state.pendingEntries, key);
      renderActiveTab();
      updateShellMeta();
      showNotice(
        nextEntry.draft
          ? '已取消显示，项目恢复原状态并移出待提交队列。'
          : '已取消隐藏，项目恢复原状态并移出待提交队列。',
        'info',
      );
      return;
    }

    state.pendingEntries = upsertBatchEntry(state.pendingEntries, nextEntry);
    renderActiveTab();
    updateShellMeta();

    if (visibilityAction === 'hide') {
      showNotice(
        `项目「${entry.data.title}」已加入待隐藏队列（共 ${state.pendingEntries.length} 项）。点击顶部“统一提交”后，前台将不再展示它；可随时再次点击“显示”恢复。`,
        'info',
      );
    } else if (visibilityAction === 'show') {
      showNotice(
        `项目「${entry.data.title}」已加入待显示队列（共 ${state.pendingEntries.length} 项）。点击顶部“统一提交”后，前台会重新展示它。`,
        'info',
      );
    } else {
      showNotice(
        `项目「${entry.data.title}」的显示状态已恢复为原状态；其他待提交修改仍保留在队列中。`,
        'info',
      );
    }
  } catch (error) {
    showNotice(getErrorMessage(error), 'error');
  }
}

function deleteContentEntry(
  kind: 'post' | 'project' | 'book',
  entry:
    | ContentEntry<PostData>
    | ContentEntry<ProjectData>
    | ContentEntry<BookData>,
): void {
  const noun = kind === 'post' ? '文章' : kind === 'project' ? '项目' : '书籍';
  const pendingPut = findBatchPut(state.pendingEntries, kind, entry.path);

  if (pendingPut?.mode === 'new') {
    if (
      !window.confirm(
        `确定从待提交队列移除新建的${noun}「${entry.data.title}」吗？`,
      )
    ) {
      return;
    }

    discardPendingEntry(pendingPut.key);
    return;
  }

  const book = kind === 'book' ? (entry as ContentEntry<BookData>) : null;
  const bookPdf = book?.data.pdf;
  const pdfShared = bookPdf
    ? isBookPdfReferenced(bookPdf, entry.path)
    : false;
  const githubRepository =
    kind === 'project'
      ? githubRepositoryFromExtra(
          (entry as ContentEntry<ProjectData>).extra,
        )
      : null;
  const confirmed = window.confirm(
    `确定将${noun}「${entry.data.title}」加入待删除队列吗？\n\n${
      bookPdf && !pdfShared
        ? '统一提交后，对应的 PDF 文件也会一并从仓库删除。'
        : ''
    }不会立即删除；点击顶部“统一提交”后才会写入 GitHub，公开页面会在 Actions 完成后移除。${
      githubRepository
        ? '\n\n这是 GitHub 自动同步项目：统一提交后还会写入隐藏名单，后续每日同步不会重新导入。如果只是想暂时不在前台展示，请取消后点击“隐藏”，可随时恢复显示并保留手动修改。'
        : ''
    }需要时可在 GitHub 提交历史中恢复。`,
  );

  if (!confirmed) {
    return;
  }

  const app = requireAppState();
  const sha = currentSha(entry.path);

  if (!sha) {
    showNotice('文件已不存在，请刷新仓库。', 'error');
    return;
  }

  const changes: CommitChange[] = [
    { action: 'delete', path: entry.path, expectedSha: sha },
  ];

  if (bookPdf && !pdfShared) {
    const pdfRepositoryPath = `public${bookPdf}`;
    const pdfSha = app.client.getBlobSha(pdfRepositoryPath);

    if (pdfSha) {
      changes.push({
        action: 'delete',
        path: pdfRepositoryPath,
        expectedSha: pdfSha,
      });
    }
  }

  state.pendingEntries = upsertBatchEntry(state.pendingEntries, {
    key: batchEntryKey(kind, entry.path),
    kind,
    action: 'delete',
    path: entry.path,
    title: entry.data.title,
    changes,
    mode: 'edit',
    originalPath: entry.path,
    originalSource: entry.source,
    slug: effectiveEntrySlug(entry),
    slugTouched: true,
    data: clone(entry.data),
    body: entry.body,
    extra: clone(entry.extra),
    draft: entry.data.draft,
    githubRepository: githubRepository ?? undefined,
  });
  renderActiveTab();
  updateShellMeta();
  showNotice(
    `${noun}「${entry.data.title}」已加入待删除队列（共 ${state.pendingEntries.length} 项）。点击顶部“统一提交”后才会真正删除。`,
    'info',
  );
}

function renderPostsView(container: HTMLElement): void {
  const newButton = actionButton('新建文章', 'primary', { icon: '+' });
  newButton.addEventListener('click', openNewPostEditor);
  const listHost = el('div', { className: 'adm-entry-list' });

  const renderList = (): void => {
    const query = state.postsQuery.trim().toLocaleLowerCase();
    const filtered = state.posts.filter((entry) => {
      const matchesStatus =
        state.postsStatus === 'all' ||
        (state.postsStatus === 'draft' && entry.data.draft) ||
        (state.postsStatus === 'published' && !entry.data.draft);
      const haystack = [
        entry.data.title,
        entry.data.description,
        entry.data.tags.join(' '),
        effectiveEntrySlug(entry),
      ]
        .join(' ')
        .toLocaleLowerCase();
      return matchesStatus && (!query || haystack.includes(query));
    });

    if (filtered.length === 0) {
      listHost.replaceChildren(
        el(
          'div',
          { className: 'adm-empty' },
          el('strong', {
            text: state.posts.length === 0 ? '还没有文章' : '没有匹配的文章',
          }),
          el('p', {
            text:
              state.posts.length === 0
                ? '点击“新建文章”，后台会创建 .mdx 文件并加入待提交队列。'
                : '调整搜索词或状态筛选后再试。',
          }),
        ),
      );
      return;
    }

    listHost.replaceChildren(
      el('p', {
        className: 'adm-list-summary',
        text: `显示 ${filtered.length} / ${state.posts.length} 篇文章`,
      }),
      ...filtered.map((entry) => {
        const editButton = actionButton('编辑', 'secondary', { small: true });
        editButton.addEventListener('click', () => openPostEditor(entry));
        const deleteButton = actionButton('删除', 'danger', { small: true });
        deleteButton.addEventListener('click', () => {
          deleteContentEntry('post', entry);
        });
        return el(
          'article',
          { className: 'adm-entry-card' },
          el(
            'div',
            { className: 'adm-entry-card__main' },
            el(
              'div',
              { className: 'adm-entry-card__badges' },
              el('span', {
                className: `adm-pill ${entry.data.draft ? 'adm-pill--draft' : 'adm-pill--live'}`,
                text: entry.data.draft ? '草稿' : '已发布',
              }),
              entry.data.featured
                ? el('span', { className: 'adm-pill adm-pill--accent', text: '精选' })
                : null,
              el('span', { className: 'adm-pill adm-pill--plain', text: entry.data.pubDate }),
            ),
            el('h2', { text: entry.data.title }),
            el('p', { className: 'adm-entry-card__description', text: entry.data.description }),
            el(
              'div',
              { className: 'adm-entry-card__meta' },
              el('code', { text: entry.path }),
              el('span', { text: `slug: ${effectiveEntrySlug(entry)}` }),
              ...entry.data.tags.map((tag) =>
                el('span', { className: 'adm-tag', text: `# ${tag}` }),
              ),
            ),
          ),
          el('div', { className: 'adm-entry-card__actions' }, editButton, deleteButton),
        );
      }),
    );
  };

  const searchInput = textInput(state.postsQuery, {
    placeholder: '搜索标题、摘要、标签或 slug',
    type: 'search',
  });
  searchInput.addEventListener('input', () => {
    state.postsQuery = searchInput.value;
    renderList();
  });
  const statusSelect = selectInput(state.postsStatus, [
    { value: 'all', label: '全部状态' },
    { value: 'published', label: '仅已发布' },
    { value: 'draft', label: '仅草稿' },
  ]);
  statusSelect.addEventListener('change', () => {
    state.postsStatus = statusSelect.value as AppState['postsStatus'];
    renderList();
  });

  container.replaceChildren(
    el(
      'div',
      { className: 'adm-view' },
      pageHeader(
        'WRITING / POSTS',
        '文章',
        '新建、编辑、隐藏或删除文章。修改先加入待提交队列，可统一提交一次到 GitHub，并由 Actions 自动部署。',
        [newButton],
      ),
      renderPendingPanel('post'),
      el(
        'div',
        { className: 'adm-filter-bar' },
        el('label', { className: 'adm-filter-bar__search' }, searchInput),
        el('label', { className: 'adm-filter-bar__select' }, statusSelect),
      ),
      listHost,
    ),
  );
  renderList();
}

function openNewProjectEditor(): void {
  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  discardContentStaging();
  const data: ProjectData = {
    title: '',
    summary: '',
    type: 'product',
    year: String(new Date().getFullYear()),
    role: '',
    status: 'building',
    stack: [],
    featured: false,
    accent: 'blue',
    linkMode: 'internal',
    highlights: [],
    draft: true,
  };
  state.editor = {
    kind: 'project',
    mode: 'new',
    originalPath: null,
    originalSource: '',
    slug: '',
    slugTouched: false,
    data,
    body: '',
    extra: {},
    dirty: false,
  };
  renderActiveTab();
}

function openProjectEditor(entry: ContentEntry<ProjectData>): void {
  const pending = findBatchPut(state.pendingEntries, 'project', entry.path);

  if (pending) {
    openPendingEntry(pending);
    return;
  }

  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  discardContentStaging();
  state.editor = {
    kind: 'project',
    mode: 'edit',
    originalPath: entry.path,
    originalSource: entry.source,
    slug: effectiveEntrySlug(entry),
    slugTouched: true,
    data: clone(entry.data),
    body: entry.body,
    extra: clone(entry.extra),
    dirty: false,
  };
  renderActiveTab();
}

async function saveProjectEditor(): Promise<void> {
  const editor = state.editor;

  if (!editor || editor.kind !== 'project') {
    throw new Error('项目编辑器状态已失效。');
  }

  const validated = validateProjectData(editor.data);
  editor.data = validated;
  let path: string;
  let expectedSha: string | null = null;

  if (editor.mode === 'new') {
    const slug = editor.slug.trim().toLowerCase();

    if (!isValidSlug(slug)) {
      throw new ValidationError([
        {
          field: 'slug',
          message: 'slug 只能包含小写英文字母、数字与连字符，例如 my-new-project',
        },
      ]);
    }

    const pendingPath = editor.pendingKey
      ? state.pendingEntries.find((entry) => entry.key === editor.pendingKey)
          ?.path ?? null
      : null;
    assertSlugAvailable('project', slug, pendingPath);
    editor.slug = slug;
    path = `${PROJECTS_DIRECTORY}/${slug}.mdx`;
  } else {
    if (!editor.originalPath) {
      throw new Error('缺少原始项目路径。');
    }

    path = editor.originalPath;
    expectedSha = currentSha(path);

    if (!expectedSha) {
      throw new Error('原项目文件已不存在，请刷新仓库后重试。');
    }
  }

  const source = serializeMarkdownDocument(
    { ...editor.extra, ...validated },
    editor.body,
  );
  const changes: CommitChange[] = [];

  if (editor.mode === 'new' || source !== editor.originalSource) {
    changes.push({
      action: 'put',
      path,
      content: source,
      expectedSha,
    });
  }

  const staged = state.stagedImages.get('content-cover');

  if (staged) {
    if (validated.cover === staged.referencePath) {
      changes.push({
        action: 'put',
        path: staged.repositoryPath,
        content: staged.bytes,
        expectedSha: null,
      });
    } else {
      discardStagedImage('content-cover');
    }
  }

  if (changes.length === 0) {
    finishEditorWithoutChanges(editor);
    return;
  }

  stageContentEditor(editor, {
    path,
    changes,
    title: validated.title,
    draft: validated.draft,
    noun: '项目',
  });
}

function renderProjectEditor(
  container: HTMLElement,
  editor: ProjectEditor,
): void {
  const form = el('form', { className: 'adm-form' });
  const data = editor.data;
  const autoSynced = githubRepositoryFromExtra(editor.extra) !== null;

  let importCard: HTMLElement | null = null;

  if (editor.mode === 'new') {
    const importUrlInput = textInput('', {
      type: 'url',
      placeholder: 'https://github.com/owner/repository',
    });
    const importButton = actionButton('读取 GitHub 详情', 'primary', {
      icon: '↗',
    });
    importButton.classList.add('js-admin-action');
    importButton.addEventListener('click', () => {
      const repositoryUrl = importUrlInput.value.trim();

      if (!repositoryUrl) {
        showNotice('请先粘贴 GitHub 仓库链接。', 'error');
        importUrlInput.focus();
        return;
      }

      void perform('正在读取 GitHub 项目详情…', async () => {
        const imported = await fetchGitHubProjectDetails(repositoryUrl);
        editor.data = {
          ...imported.data,
          ...(editor.data.cover ? { cover: editor.data.cover } : {}),
        };
        editor.body = imported.body;
        editor.extra = {};

        if (!editor.slugTouched) {
          editor.slug = suggestAsciiSlug(
            imported.data.title,
            'project',
            todayString(),
          );
        }

        editor.dirty = true;
        updateDirtyIndicators();
        renderActiveTab();
        showNotice(
          '已从 GitHub 读取项目信息并填入表单；默认保存为草稿，请确认内容后点击“加入待提交”。',
          'success',
        );
      });
    });

    importCard = card(
      '从 Git 链接快速新增',
      '粘贴公开 GitHub 仓库地址，自动填写项目名称、简介、技术栈、仓库链接、年份和基础亮点；支持 HTTPS 与 SSH 格式。',
      [
        el(
          'div',
          { className: 'adm-import-row' },
          field('GitHub 仓库链接', importUrlInput, {
            hint: '例如 https://github.com/wangpeng822/personal-blog 或 git@github.com:owner/repo.git。',
          }),
          el('div', { className: 'adm-import-row__action' }, importButton),
        ),
      ],
      { eyebrow: 'GIT IMPORT / 00', className: 'adm-card--import' },
    );
  }

  const titleInput = textInput(data.title, { placeholder: '项目名称' });
  titleInput.addEventListener('input', () => {
    data.title = titleInput.value;
    markEditorDirty(editor);

    if (editor.mode === 'new' && !editor.slugTouched) {
      const suggested = titleInput.value.trim()
        ? suggestAsciiSlug(titleInput.value, 'project', todayString())
        : '';
      editor.slug = suggested;
      const slugControl = form.querySelector<HTMLInputElement>('#project-slug-input');

      if (slugControl) {
        slugControl.value = suggested;
      }
    }
  });

  const slugInput = textInput(editor.slug, {
    placeholder: 'my-new-project',
    readonly: editor.mode === 'edit',
  });
  slugInput.id = 'project-slug-input';
  slugInput.addEventListener('input', () => {
    editor.slug = slugInput.value;
    editor.slugTouched = true;
    markEditorDirty(editor);
  });

  const summaryInput = textArea(data.summary, {
    rows: 3,
    placeholder: '用 10–160 个字符说明这个项目解决了什么问题。',
  });
  summaryInput.addEventListener('input', () => {
    data.summary = summaryInput.value;
    markEditorDirty(editor);
  });

  const typeSelect = selectInput(data.type, PROJECT_TYPE_OPTIONS);
  typeSelect.addEventListener('change', () => {
    data.type = typeSelect.value as ProjectType;
    markEditorDirty(editor);
  });
  const yearInput = textInput(data.year, { placeholder: '2026 或 2025—2026' });
  yearInput.addEventListener('input', () => {
    data.year = yearInput.value;
    markEditorDirty(editor);
  });
  const roleInput = textInput(data.role, { placeholder: '独立开发 / 产品设计' });
  roleInput.addEventListener('input', () => {
    data.role = roleInput.value;
    markEditorDirty(editor);
  });
  const statusSelect = selectInput(data.status, PROJECT_STATUS_OPTIONS);
  statusSelect.addEventListener('change', () => {
    data.status = statusSelect.value as ProjectStatus;
    markEditorDirty(editor);
  });
  const accentSelect = selectInput(data.accent, ACCENT_OPTIONS);
  accentSelect.addEventListener('change', () => {
    data.accent = accentSelect.value as ProjectAccent;
    markEditorDirty(editor);
  });
  const linkModeSelect = selectInput(data.linkMode, LINK_MODE_OPTIONS);
  linkModeSelect.addEventListener('change', () => {
    data.linkMode = linkModeSelect.value as ProjectLinkMode;
    markEditorDirty(editor);
  });
  const orderInput = textInput(data.order === undefined ? '' : String(data.order), {
    type: 'number',
    min: '0',
    max: '999',
    step: '1',
    inputMode: 'numeric',
    placeholder: '例如 1',
  });
  orderInput.addEventListener('input', () => {
    data.order = orderInput.value === '' ? undefined : Number(orderInput.value);
    markEditorDirty(editor);
  });
  const updatedDateInput = textInput(data.updatedDate ?? '', { type: 'date' });
  updatedDateInput.addEventListener('input', () => {
    data.updatedDate = updatedDateInput.value || undefined;
    markEditorDirty(editor);
  });

  const stackInput = textArea(data.stack.join('\n'), {
    rows: 5,
    placeholder: 'TypeScript\nSQLite\nCRDT',
  });
  stackInput.addEventListener('input', () => {
    data.stack = stackInput.value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    markEditorDirty(editor);
  });
  const highlightsInput = textArea(data.highlights.join('\n'), {
    rows: 5,
    placeholder: '每行一条项目亮点，最多 4 条',
  });
  highlightsInput.addEventListener('input', () => {
    data.highlights = highlightsInput.value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    markEditorDirty(editor);
  });

  const featuredInput = el('input', { attrs: { type: 'checkbox' } });
  featuredInput.checked = data.featured;
  featuredInput.addEventListener('change', () => {
    data.featured = featuredInput.checked;
    markEditorDirty(editor);
  });
  const draftInput = el('input', { attrs: { type: 'checkbox' } });
  draftInput.checked = data.draft;
  draftInput.addEventListener('change', () => {
    data.draft = draftInput.checked;
    markEditorDirty(editor);
  });

  const coreCard = card(
    '项目信息',
    '这些字段决定项目卡片、详情页、筛选与排序。编辑已有项目时 URL slug 保持不变。',
    [
      el(
        'div',
        { className: 'adm-form-grid' },
        field('项目名称', titleInput, { wide: true }),
        field(
          editor.mode === 'new' ? 'URL slug / 文件名' : 'URL slug（编辑时固定）',
          slugInput,
          {
            hint:
              editor.mode === 'new'
                ? '只允许小写英文字母、数字与连字符。'
                : '避免已有站内链接失效，后台不修改原文件名与自定义 slug。',
          },
        ),
        field('年份', yearInput, { hint: '格式：2026 或 2025—2026。' }),
        field('项目类型', typeSelect),
        field('项目状态', statusSelect),
        field('我的角色', roleInput),
        field('视觉强调色', accentSelect),
        field('卡片链接模式', linkModeSelect, {
          hint: 'external 时必须填写下面的“主链接”。',
        }),
        field('排序权重', orderInput, {
          optional: true,
          hint: '0–999 的整数，越小越靠前。',
        }),
        field('更新日期', updatedDateInput, { optional: true }),
        field('项目简介', summaryInput, { wide: true }),
        el(
          'div',
          { className: 'adm-check-row adm-field--wide' },
          checkField('设为精选', featuredInput, '精选项目会优先进入首页与作品列表。'),
          checkField(
            '保存为草稿',
            draftInput,
            autoSynced
              ? 'GitHub 同步项目勾选后相当于“隐藏”：不会进入前台列表、详情页或 sitemap；每日同步不会覆盖该设置，可在项目列表点击“显示”恢复。'
              : '草稿不会进入生产页面、列表或 sitemap。',
          ),
        ),
      ),
    ],
    { eyebrow: 'PROJECT META / 01' },
  );

  const links = data.links ?? {};
  const linkFields: HTMLElement[] = [];

  for (const [key, label] of [
    ['primary', '主链接'],
    ['demo', '演示地址'],
    ['repo', '源码仓库'],
    ['article', '相关文章'],
  ] as const) {
    const input = textInput(links[key] ?? '', {
      type: 'url',
      placeholder: 'https://…',
    });
    input.addEventListener('input', () => {
      const nextLinks = { ...(data.links ?? {}) };
      const value = input.value.trim();

      if (value) {
        nextLinks[key] = value;
      } else {
        delete nextLinks[key];
      }

      data.links = Object.keys(nextLinks).length > 0 ? nextLinks : undefined;
      markEditorDirty(editor);
    });
    linkFields.push(field(label, input, {
      optional: key !== 'primary',
      hint: key === 'primary' && data.linkMode === 'external'
        ? '当前链接模式为 external，此项必填。'
        : undefined,
    }));
  }
  const linksCard = card(
    '项目链接',
    '所有非空链接都必须是完整的 http(s) 地址；不会接受 javascript: 等协议。',
    [el('div', { className: 'adm-form-grid' }, ...linkFields)],
    { eyebrow: 'LINKS / 02' },
  );

  const listsCard = card(
    '技术栈与亮点',
    '每行填写一项；技术栈 1–8 项，项目亮点最多 4 条。',
    [
      el(
        'div',
        { className: 'adm-form-grid adm-form-grid--two' },
        field('技术栈', stackInput),
        field('项目亮点', highlightsInput),
      ),
    ],
    { eyebrow: 'DETAILS / 03' },
  );

  const coverInput = textInput(data.cover ?? '', {
    placeholder: '../../assets/projects/your-cover.webp',
  });
  coverInput.addEventListener('input', () => {
    const value = coverInput.value.trim();
    data.cover = value || undefined;
    const staged = state.stagedImages.get('content-cover');

    if (staged && staged.referencePath !== value) {
      discardStagedImage('content-cover');
    }

    markEditorDirty(editor);
  });
  const coverCard = card(
    '项目封面',
    '上传的图片会写入 src/assets/projects/，不覆盖旧文件。',
    [
      field('封面相对路径', coverInput, {
        wide: true,
        hint: '可留空使用自动生成的几何视觉。',
      }),
      createCoverEditor(editor, 'project-cover', '项目封面'),
    ],
    { eyebrow: 'COVER / 04' },
  );

  const bodyInput = textArea(editor.body, {
    rows: 22,
    placeholder: '## 项目背景\n\n可以完整撰写案例，也可以留空由站点自动生成项目概览。',
    className: 'adm-code-textarea',
  });
  bodyInput.addEventListener('input', () => {
    editor.body = bodyInput.value;
    markEditorDirty(editor);
  });
  const bodyCard = card(
    '项目正文',
    '支持 Markdown / MDX。正文留空时，详情页仍会根据上面的项目字段生成完整概览。',
    [field('项目正文', bodyInput, { wide: true })],
    { eyebrow: 'CONTENT / 05', className: 'adm-card--wide' },
  );

  form.append(
    ...(importCard ? [importCard] : []),
    coreCard,
    linksCard,
    listsCard,
    coverCard,
    bodyCard,
  );
  const githubRepository =
    editor.mode === 'edit' ? githubRepositoryFromExtra(editor.extra) : null;
  makeEditorShell(container, {
    eyebrow: editor.mode === 'new' ? 'NEW PROJECT' : 'EDIT PROJECT',
    title: editor.mode === 'new' ? '新建项目' : `编辑：${data.title || '未命名项目'}`,
    description:
      editor.mode === 'new'
        ? '新项目默认保存为草稿；填写完整案例后加入待提交队列，最后统一提交。'
        : githubRepository
          ? `GitHub 自动同步仓库：${githubRepository.fullName}。每日更新仓库地址与基础信息，手动修改过的字段会保留。文件：${editor.originalPath}`
          : `文件：${editor.originalPath}`,
    backToList: closeEditor,
    saveAction: saveProjectEditor,
    busyLabel: '正在加入待提交队列…',
    saveLabel: '加入待提交',
    form,
  });
}

function describeGithubProjectSync(): string {
  const summary = summarizeGithubProjectSync(
    state.repo?.files.get(GITHUB_PROJECTS_STATE_PATH)?.content,
  );
  let hiddenCount = 0;

  try {
    hiddenCount = parseGithubProjectsHiddenState(
      state.repo?.files.get(GITHUB_PROJECTS_HIDDEN_PATH)?.content,
    ).repositories.length;
  } catch {
    hiddenCount = 0;
  }

  const base =
    'GitHub 公开仓库每天自动同步；用项目卡片上的“隐藏/显示”决定前台是否展示，隐藏后仍保留在后台并可随时恢复。删除同步项目会写入隐藏名单，后续同步不再重新导入。';

  if (!summary) {
    return base;
  }

  const syncedAt = new Date(summary.syncedAt);
  const timeLabel = Number.isNaN(syncedAt.getTime())
    ? '时间未知'
    : syncedAt.toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

  return `GitHub 公开仓库每天自动同步（@${summary.owner}，上次更新 ${timeLabel}，共 ${summary.repositoryCount} 个仓库${
    hiddenCount > 0 ? `，其中隐藏 ${hiddenCount} 个` : ''
  }）。后台删除会写入隐藏名单，后续同步不会重新导入。`;
}

function requestGithubProjectSync(): void {
  if (state.busy) {
    return;
  }

  if (state.pendingEntries.length > 0) {
    showNotice(
      '待提交队列中还有内容修改。请先统一提交或移出队列，再手工同步，避免同步结果与待提交修改发生冲突。',
      'error',
    );
    return;
  }

  if (
    !window.confirm(
      '立即同步公开 GitHub 仓库吗？\n\n后台会创建一个只包含同步请求的 commit，并启动 Sync GitHub Projects。同步通常需要 1–2 分钟，完成后点击“刷新仓库”查看最新项目。',
    )
  ) {
    return;
  }

  void perform('正在提交手工同步请求…', async () => {
    const app = requireAppState();
    const path = GITHUB_PROJECTS_SYNC_REQUEST_PATH;
    const result = await app.client.commit(
      [
        {
          action: 'put',
          path,
          content: createGithubProjectSyncRequest(),
          expectedSha: app.client.getBlobSha(path),
        },
      ],
      'chore(projects): request GitHub sync',
    );
    handleCommitSuccess(
      result,
      '手工同步请求已提交，GitHub Actions 将重新读取公开仓库。完成后点击“刷新仓库”查看最新项目。',
      'content',
    );
  });
}

function renderProjectsView(container: HTMLElement): void {
  const newButton = actionButton('新建项目', 'primary', { icon: '+' });
  newButton.addEventListener('click', openNewProjectEditor);
  const syncButton = actionButton('立即同步', 'secondary', {
    icon: '↻',
    title: '立即触发公开 GitHub 仓库同步',
  });
  syncButton.addEventListener('click', requestGithubProjectSync);
  const listHost = el('div', { className: 'adm-entry-list' });

  const renderList = (): void => {
    const query = state.projectsQuery.trim().toLocaleLowerCase();
    const filtered = state.projects.filter((entry) => {
      const matchesStatus =
        state.projectsStatus === 'all' ||
        (state.projectsStatus === 'draft' && entry.data.draft) ||
        (state.projectsStatus === 'published' && !entry.data.draft);
      const haystack = [
        entry.data.title,
        entry.data.summary,
        entry.data.stack.join(' '),
        effectiveEntrySlug(entry),
      ]
        .join(' ')
        .toLocaleLowerCase();
      return matchesStatus && (!query || haystack.includes(query));
    });

    if (filtered.length === 0) {
      listHost.replaceChildren(
        el(
          'div',
          { className: 'adm-empty' },
          el('strong', {
            text: state.projects.length === 0 ? '还没有项目' : '没有匹配的项目',
          }),
          el('p', {
            text:
              state.projects.length === 0
                ? '点击“新建项目”，添加你的第一个作品或开源仓库。'
                : '调整搜索词或状态筛选后再试。',
          }),
        ),
      );
      return;
    }

    listHost.replaceChildren(
      el('p', {
        className: 'adm-list-summary',
        text: `显示 ${filtered.length} / ${state.projects.length} 个项目`,
      }),
      ...filtered.map((entry) => {
        const githubRepository = githubRepositoryFromExtra(entry.extra);
        const pendingPut = findBatchPut(state.pendingEntries, 'project', entry.path);
        const pendingDelete = state.pendingEntries.some(
          (item) =>
            item.kind === 'project' &&
            item.action === 'delete' &&
            item.path === entry.path,
        );
        const effectiveDraft = pendingPut ? pendingPut.draft : entry.data.draft;
        const pendingVisibility =
          pendingPut && pendingPut.draft !== entry.data.draft
            ? pendingPut.draft
              ? 'hide'
              : 'show'
            : null;
        const statusLabel =
          pendingVisibility === 'hide'
            ? '待隐藏'
            : pendingVisibility === 'show'
              ? '待显示'
              : effectiveDraft
                ? githubRepository
                  ? '已隐藏'
                  : '草稿'
                : '已发布';
        const editButton = actionButton('编辑', 'secondary', { small: true });
        editButton.addEventListener('click', () => openProjectEditor(entry));
        const actions: HTMLButtonElement[] = [editButton];

        if (githubRepository && !pendingDelete) {
          const visibilityButton = actionButton(
            effectiveDraft ? '显示' : '隐藏',
            'secondary',
            {
              small: true,
              title: effectiveDraft
                ? '统一提交后在博客前台重新展示这个仓库'
                : '统一提交后在博客前台隐藏这个仓库，可随时恢复显示',
            },
          );
          visibilityButton.addEventListener('click', () => {
            toggleGithubProjectVisibility(entry);
          });
          actions.push(visibilityButton);
        }

        const deleteButton = actionButton('删除', 'danger', { small: true });
        deleteButton.addEventListener('click', () => {
          deleteContentEntry('project', entry);
        });
        actions.push(deleteButton);
        return el(
          'article',
          { className: 'adm-entry-card' },
          el(
            'div',
            { className: 'adm-entry-card__main' },
            el(
              'div',
              { className: 'adm-entry-card__badges' },
              el('span', {
                className: `adm-pill ${effectiveDraft ? 'adm-pill--draft' : 'adm-pill--live'}`,
                text: statusLabel,
              }),
              entry.data.featured
                ? el('span', { className: 'adm-pill adm-pill--accent', text: '精选' })
                : null,
              el('span', { className: 'adm-pill adm-pill--plain', text: entry.data.type }),
              el('span', { className: 'adm-pill adm-pill--plain', text: entry.data.year }),
              githubRepository
                ? el('span', {
                    className: 'adm-pill adm-pill--plain',
                    text: 'GitHub 同步',
                    attrs: { title: githubRepository.fullName },
                  })
                : null,
            ),
            el('h2', { text: entry.data.title }),
            el('p', { className: 'adm-entry-card__description', text: entry.data.summary }),
            el(
              'div',
              { className: 'adm-entry-card__meta' },
              el('code', { text: entry.path }),
              el('span', { text: `slug: ${effectiveEntrySlug(entry)}` }),
              el('span', { text: `状态: ${entry.data.status}` }),
              ...entry.data.stack.map((item) =>
                el('span', { className: 'adm-tag', text: item }),
              ),
            ),
          ),
          el('div', { className: 'adm-entry-card__actions' }, ...actions),
        );
      }),
    );
  };

  const searchInput = textInput(state.projectsQuery, {
    placeholder: '搜索项目名称、简介、技术栈或 slug',
    type: 'search',
  });
  searchInput.addEventListener('input', () => {
    state.projectsQuery = searchInput.value;
    renderList();
  });
  const statusSelect = selectInput(state.projectsStatus, [
    { value: 'all', label: '全部状态' },
    { value: 'published', label: '仅已发布' },
    { value: 'draft', label: '仅草稿 / 已隐藏' },
  ]);
  statusSelect.addEventListener('change', () => {
    state.projectsStatus = statusSelect.value as AppState['projectsStatus'];
    renderList();
  });

  container.replaceChildren(
    el(
      'div',
      { className: 'adm-view' },
      pageHeader(
        'WORKS / PROJECTS',
        '开源与项目',
        describeGithubProjectSync(),
        [syncButton, newButton],
      ),
      renderPendingPanel('project'),
      el(
        'div',
        { className: 'adm-filter-bar' },
        el('label', { className: 'adm-filter-bar__search' }, searchInput),
        el('label', { className: 'adm-filter-bar__select' }, statusSelect),
      ),
      listHost,
    ),
  );
  renderList();
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function openNewBookEditor(): void {
  discardContentStaging();
  const data: BookData = {
    title: '',
    featured: false,
    draft: true,
  };

  state.editor = {
    kind: 'book',
    mode: 'new',
    originalPath: null,
    originalSource: '',
    slug: '',
    slugTouched: false,
    data,
    body: '',
    extra: {},
    dirty: false,
  };
  renderActiveTab();
}

function openBookEditor(entry: ContentEntry<BookData>): void {
  const pending = findBatchPut(state.pendingEntries, 'book', entry.path);

  if (pending) {
    openPendingEntry(pending);
    return;
  }

  if (state.editor && !confirmDiscardEditor(state.editor)) {
    return;
  }

  discardContentStaging();
  state.editor = {
    kind: 'book',
    mode: 'edit',
    originalPath: entry.path,
    originalSource: entry.source,
    slug: effectiveEntrySlug(entry),
    slugTouched: true,
    data: clone(entry.data),
    body: entry.body,
    extra: clone(entry.extra),
    dirty: false,
  };
  renderActiveTab();
}

async function saveBookEditor(): Promise<void> {
  const editor = state.editor;

  if (!editor || editor.kind !== 'book') {
    throw new Error('书籍编辑器状态已失效。');
  }

  const validated = validateBookData(editor.data);
  let autoCoverNote = '';

  if (
    validated.pdf &&
    !validated.cover &&
    state.stagedBookPdf &&
    validated.pdf === state.stagedBookPdf.referencePath
  ) {
    try {
      const coverFile = await renderPdfFirstPageCover(
        state.stagedBookPdf.bytes,
        state.stagedBookPdf.originalName,
      );
      const cover = await stageImage(
        'content-cover',
        'book-cover',
        coverFile,
      );
      validated.cover = cover.referencePath;
    } catch {
      autoCoverNote = ' PDF 首页封面生成失败，当前使用几何封面。';
    }
  }

  editor.data = validated;
  let path: string;
  let expectedSha: string | null = null;

  if (editor.mode === 'new') {
    const slug = (
      editor.slug.trim() ||
      suggestAsciiSlug(validated.title, 'book', todayString())
    ).toLowerCase();

    if (!isValidSlug(slug)) {
      throw new ValidationError([
        {
          field: 'slug',
          message: 'slug 只能包含小写英文字母、数字与连字符，例如 backend-notes',
        },
      ]);
    }

    const pendingPath = editor.pendingKey
      ? state.pendingEntries.find((entry) => entry.key === editor.pendingKey)
          ?.path ?? null
      : null;
    assertSlugAvailable('book', slug, pendingPath);
    editor.slug = slug;
    path = `${BOOKS_DIRECTORY}/${slug}.mdx`;
  } else {
    if (!editor.originalPath) {
      throw new Error('缺少原始书籍路径。');
    }

    path = editor.originalPath;
    expectedSha = currentSha(path);

    if (!expectedSha) {
      throw new Error('原书籍文件已不存在，请刷新仓库后重试。');
    }
  }

  const source = serializeMarkdownDocument(
    { ...editor.extra, ...validated },
    editor.body,
  );
  const changes: CommitChange[] = [];

  if (editor.mode === 'new' || source !== editor.originalSource) {
    changes.push({
      action: 'put',
      path,
      content: source,
      expectedSha,
    });
  }

  const stagedCover = state.stagedImages.get('content-cover');

  if (stagedCover) {
    if (validated.cover === stagedCover.referencePath) {
      changes.push({
        action: 'put',
        path: stagedCover.repositoryPath,
        content: stagedCover.bytes,
        expectedSha: null,
      });
    } else {
      discardStagedImage('content-cover');
    }
  }

  if (state.stagedBookPdf) {
    if (validated.pdf === state.stagedBookPdf.referencePath) {
      changes.push({
        action: 'put',
        path: state.stagedBookPdf.repositoryPath,
        content: state.stagedBookPdf.bytes,
        expectedSha: null,
      });
    } else {
      discardStagedBookPdf();
    }
  }

  if (changes.length === 0) {
    finishEditorWithoutChanges(editor);
    return;
  }

  stageContentEditor(editor, {
    path,
    changes,
    title: validated.title,
    draft: validated.draft,
    noun: '书籍',
    note: autoCoverNote,
  });
}

function renderBookEditor(
  container: HTMLElement,
  editor: BookEditor,
): void {
  const form = el('form', { className: 'adm-form' });
  const data = editor.data;
  const titleInput = textInput(data.title, {
    placeholder: '例如：Java 后端工程实践笔记',
    required: true,
  });
  titleInput.maxLength = 80;
  titleInput.addEventListener('input', () => {
    data.title = titleInput.value;
    markEditorDirty(editor);

    if (editor.mode === 'new' && !editor.slugTouched) {
      const suggested = titleInput.value.trim()
        ? suggestAsciiSlug(titleInput.value, 'book', todayString())
        : '';
      editor.slug = suggested;
      const slugControl = form.querySelector<HTMLInputElement>('#book-slug-input');

      if (slugControl) {
        slugControl.value = suggested;
      }
    }
  });

  const slugInput = textInput(editor.slug, {
    placeholder: 'backend-notes',
    readonly: editor.mode === 'edit',
  });
  slugInput.id = 'book-slug-input';
  slugInput.addEventListener('input', () => {
    editor.slug = slugInput.value;
    editor.slugTouched = true;
    markEditorDirty(editor);
  });

  const authorInput = textInput(data.author ?? '', {
    placeholder: '可选，例如作者名称',
  });
  authorInput.addEventListener('input', () => {
    data.author = authorInput.value;
    markEditorDirty(editor);
  });

  const descriptionInput = textArea(data.description ?? '', {
    rows: 3,
    placeholder: '可选，介绍这本书的内容与适合的读者。',
  });
  descriptionInput.addEventListener('input', () => {
    data.description = descriptionInput.value;
    markEditorDirty(editor);
  });

  const yearInput = textInput(data.year ?? '', {
    placeholder: '可选，例如 2026',
  });
  yearInput.addEventListener('input', () => {
    data.year = yearInput.value;
    markEditorDirty(editor);
  });

  const tagsInput = textArea((data.tags ?? []).join('\n'), {
    rows: 4,
    placeholder: '可选，每个标签一行',
  });
  tagsInput.addEventListener('input', () => {
    data.tags = tagsInput.value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    markEditorDirty(editor);
  });

  const orderInput = textInput(
    data.order === undefined ? '' : String(data.order),
    {
      type: 'number',
      min: '0',
      max: '999',
      step: '1',
      inputMode: 'numeric',
      placeholder: '例如 1',
    },
  );
  orderInput.addEventListener('input', () => {
    data.order = orderInput.value === '' ? undefined : Number(orderInput.value);
    markEditorDirty(editor);
  });

  const updatedDateInput = textInput(data.updatedDate ?? '', {
    type: 'date',
  });
  updatedDateInput.addEventListener('input', () => {
    data.updatedDate = updatedDateInput.value || undefined;
    markEditorDirty(editor);
  });

  const featuredInput = el('input', { attrs: { type: 'checkbox' } });
  featuredInput.checked = data.featured;
  featuredInput.addEventListener('change', () => {
    data.featured = featuredInput.checked;
    markEditorDirty(editor);
  });
  const draftInput = el('input', { attrs: { type: 'checkbox' } });
  draftInput.checked = data.draft;
  draftInput.addEventListener('change', () => {
    data.draft = draftInput.checked;
    markEditorDirty(editor);
  });

  const coreCard = card(
    '书籍信息',
    '仅书籍名称必填（最多 80 个字符），其余信息均可留空；编辑已有书籍时 URL slug 保持不变。',
    [
      el(
        'div',
        { className: 'adm-form-grid' },
        field('书籍名称', titleInput, {
          wide: true,
          hint: '必填，最多 80 个字符。',
        }),
        field(
          editor.mode === 'new' ? 'URL slug / 文件名' : 'URL slug（编辑时固定）',
          slugInput,
          {
            optional: true,
            hint:
              editor.mode === 'new'
                ? '可留空，保存时会按书名自动生成；只允许小写英文字母、数字与连字符。'
                : '避免已有阅读链接失效，后台不修改原文件名与自定义 slug。',
          },
        ),
        field('作者', authorInput, { optional: true }),
        field('出版年份', yearInput, { optional: true }),
        field('排序权重', orderInput, {
          optional: true,
          hint: '0–999 的整数，越小越靠前。',
        }),
        field('更新日期', updatedDateInput, { optional: true }),
        field('书籍简介', descriptionInput, { wide: true, optional: true }),
        field('书籍标签', tagsInput, { wide: true, optional: true }),
        el(
          'div',
          { className: 'adm-check-row adm-field--wide' },
          checkField('设为推荐', featuredInput, '推荐书籍会优先展示在书架顶部。'),
          checkField('保存为草稿', draftInput, '草稿不会进入生产页面、列表或 sitemap。'),
        ),
      ),
    ],
    { eyebrow: 'BOOK META / 01' },
  );

  const fileInput = el('input', {
    className: 'adm-file-input',
    attrs: {
      type: 'file',
      accept: 'application/pdf,.pdf',
      'aria-label': '选择 PDF 文件',
    },
  });
  const uploadButton = actionButton(
    state.stagedBookPdf ? '重新选择 PDF' : data.pdf ? '替换 PDF' : '选择 PDF',
    'primary',
    { icon: '↑' },
  );
  uploadButton.classList.add('js-admin-action');
  uploadButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';

    if (!file) {
      return;
    }

    void perform('正在校验 PDF 并生成首页封面…', async () => {
      const staged = await stageBookPdf(file);
      editor.data.pdf = staged.referencePath;
      const currentCover = editor.data.cover?.trim();
      const shouldGenerateCover =
        !currentCover || isPdfFirstPageCoverPath(currentCover);
      let generatedCoverName = '';
      let coverError: unknown;

      if (shouldGenerateCover) {
        if (isPdfFirstPageCoverPath(editor.data.cover)) {
          discardStagedImage('content-cover');
          editor.data.cover = undefined;
        }

        try {
          const coverFile = await renderPdfFirstPageCover(
            staged.bytes,
            file.name,
          );
          const cover = await stageImage(
            'content-cover',
            'book-cover',
            coverFile,
          );
          editor.data.cover = cover.referencePath;
          generatedCoverName = cover.originalName;
        } catch (error) {
          coverError = error;
        }
      }

      markEditorDirty(editor);
      renderActiveTab();

      if (coverError) {
        showNotice(
          `PDF「${file.name}」已保留，但未能自动生成首页封面：${getErrorMessage(coverError)}。可手动上传封面后保存。`,
          'info',
        );
      } else if (generatedCoverName) {
        showNotice(
          `已选择「${file.name}」，并自动截取 PDF 第一页作为封面；加入待提交后，统一提交时会上传。`,
          'success',
        );
      } else {
        showNotice(
          `已选择「${file.name}」，保留当前自定义封面；加入待提交后，统一提交时会上传。`,
          'success',
        );
      }
    });
  });

  const stagedPdf = state.stagedBookPdf;
  const pdfDetails: HTMLElement[] = [];

  if (stagedPdf) {
    const previewLink = el('a', {
      text: '预览待上传 PDF ↗',
      attrs: {
        href: stagedPdf.previewUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
      },
    });
    const removePdf = actionButton('移除待上传 PDF', 'danger', { small: true });
    removePdf.addEventListener('click', () => {
      const removeAutoCover = isPdfFirstPageCoverPath(editor.data.cover);
      discardStagedBookPdf();
      editor.data.pdf = undefined;

      if (removeAutoCover) {
        discardStagedImage('content-cover');
        editor.data.cover = undefined;
      }

      markEditorDirty(editor);
      renderActiveTab();
      showNotice(
        removeAutoCover
          ? '已移除待上传 PDF 和由它生成的首页封面。'
          : '已移除待上传 PDF，请重新选择文件。',
        'info',
      );
    });
    pdfDetails.push(
      el(
        'div',
        { className: 'adm-pdf-box adm-pdf-box--staged' },
        el('span', { className: 'adm-pdf-box__icon', text: 'PDF', attrs: { 'aria-hidden': 'true' } }),
        el(
          'div',
          { className: 'adm-pdf-box__body' },
          el('strong', { text: stagedPdf.originalName }),
          el('span', {
            text: `${formatFileSize(stagedPdf.size)} · 待上传至 ${stagedPdf.repositoryPath}`,
          }),
          el('div', { className: 'adm-pdf-box__links' }, previewLink, removePdf),
        ),
      ),
    );
  } else if (data.pdf) {
    pdfDetails.push(
      el(
        'div',
        { className: 'adm-pdf-box' },
        el('span', { className: 'adm-pdf-box__icon', text: 'PDF', attrs: { 'aria-hidden': 'true' } }),
        el(
          'div',
          { className: 'adm-pdf-box__body' },
          el('strong', { text: '仓库中已保存 PDF' }),
          el('span', { text: data.pdf }),
          el(
            'div',
            { className: 'adm-pdf-box__links' },
            el('a', {
              text: '打开当前 PDF ↗',
              attrs: {
                href: withBase(data.pdf),
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            }),
          ),
        ),
      ),
    );
  } else {
    pdfDetails.push(
      el('p', {
        className: 'adm-pdf-empty',
        text: '尚未上传 PDF。支持 .pdf 文件，单个文件最大 25 MB。',
      }),
    );
  }

  const pdfCard = card(
    'PDF 文件与在线阅读',
    '可选。浏览器只接受真实 PDF 内容（会校验文件头与结束标记）；上传时若未指定自定义封面，会自动截取 PDF 第一页作为封面。',
    [
      el(
        'div',
        { className: 'adm-pdf-upload' },
        el(
          'div',
          {},
          el('strong', { text: stagedPdf ? '准备上传新 PDF' : data.pdf ? '当前 PDF' : '上传 PDF' }),
          el('p', {
            text: '最大 25 MB；上传后可自动生成首页封面，建议先压缩图片与字体。',
          }),
        ),
        uploadButton,
        fileInput,
      ),
      ...pdfDetails,
    ],
    { eyebrow: 'PDF READER / 02' },
  );

  const coverInput = textInput(data.cover ?? '', {
    placeholder: '../../assets/books/your-cover.webp',
  });
  coverInput.addEventListener('input', () => {
    const value = coverInput.value.trim();
    data.cover = value || undefined;
    const staged = state.stagedImages.get('content-cover');

    if (staged && staged.referencePath !== value) {
      discardStagedImage('content-cover');
    }

    markEditorDirty(editor);
  });
  const coverCard = card(
    '书籍封面',
    '可选。上传 PDF 时若未指定自定义封面，会自动截取第一页；手动上传的封面优先级更高。',
    [
      field('封面相对路径', coverInput, {
        wide: true,
        optional: true,
        hint: '可留空；选择 PDF 后自动生成第一页封面，也可手动填写或上传覆盖。',
      }),
      createCoverEditor(editor, 'book-cover', '书籍封面'),
    ],
    { eyebrow: 'COVER / 03' },
  );

  const bodyInput = textArea(editor.body, {
    rows: 16,
    placeholder: '## 关于这本书\n\n可以介绍目录、适合的读者、阅读方式与更新记录；留空时详情页只展示书籍简介。',
    className: 'adm-code-textarea',
  });
  bodyInput.addEventListener('input', () => {
    editor.body = bodyInput.value;
    markEditorDirty(editor);
  });
  const bodyCard = card(
    '书籍介绍正文',
    '可选，支持 Markdown / MDX。用于详情页的介绍内容，不会修改 PDF 本身。',
    [field('正文', bodyInput, { wide: true })],
    { eyebrow: 'CONTENT / 04', className: 'adm-card--wide' },
  );

  form.append(coreCard, pdfCard, coverCard, bodyCard);
  makeEditorShell(container, {
    eyebrow: editor.mode === 'new' ? 'NEW BOOK' : 'EDIT BOOK',
    title: editor.mode === 'new' ? '新建书籍' : `编辑：${data.title || '未命名书籍'}`,
    description:
      editor.mode === 'new'
        ? '仅书籍名称必填；其余字段均可留空。上传 PDF 时若未指定封面，会自动截取第一页；先加入待提交队列，最后统一提交。'
        : `文件：${editor.originalPath}`,
    backToList: closeEditor,
    saveAction: saveBookEditor,
    busyLabel: '正在加入待提交队列…',
    saveLabel: '加入待提交',
    form,
  });
}

function renderBooksView(container: HTMLElement): void {
  const newButton = actionButton('新建书籍', 'primary', { icon: '+' });
  newButton.addEventListener('click', openNewBookEditor);
  const listHost = el('div', { className: 'adm-entry-list' });

  const renderList = (): void => {
    const query = state.booksQuery.trim().toLocaleLowerCase();
    const filtered = state.books.filter((entry) => {
      const matchesStatus =
        state.booksStatus === 'all' ||
        (state.booksStatus === 'draft' && entry.data.draft) ||
        (state.booksStatus === 'published' && !entry.data.draft);
      const haystack = [
        entry.data.title,
        entry.data.author ?? '',
        entry.data.description ?? '',
        (entry.data.tags ?? []).join(' '),
        entry.data.pdf ?? '',
        effectiveEntrySlug(entry),
      ]
        .join(' ')
        .toLocaleLowerCase();
      return matchesStatus && (!query || haystack.includes(query));
    });

    if (filtered.length === 0) {
      listHost.replaceChildren(
        el(
          'div',
          { className: 'adm-empty' },
          el('strong', {
            text: state.books.length === 0 ? '还没有书籍' : '没有匹配的书籍',
          }),
          el('p', {
            text:
              state.books.length === 0
                ? '点击“新建书籍”，填写书名即可创建，也可上传 PDF 与封面。'
                : '调整搜索词或状态筛选后再试。',
          }),
        ),
      );
      return;
    }

    listHost.replaceChildren(
      el('p', {
        className: 'adm-list-summary',
        text: `显示 ${filtered.length} / ${state.books.length} 本书籍`,
      }),
      ...filtered.map((entry) => {
        const editButton = actionButton('编辑', 'secondary', { small: true });
        editButton.addEventListener('click', () => openBookEditor(entry));
        const deleteButton = actionButton('删除', 'danger', { small: true });
        deleteButton.addEventListener('click', () => {
          deleteContentEntry('book', entry);
        });
        return el(
          'article',
          { className: 'adm-entry-card' },
          el(
            'div',
            { className: 'adm-entry-card__main' },
            el(
              'div',
              { className: 'adm-entry-card__badges' },
              el('span', {
                className: `adm-pill ${entry.data.draft ? 'adm-pill--draft' : 'adm-pill--live'}`,
                text: entry.data.draft ? '草稿' : '已发布',
              }),
              entry.data.featured
                ? el('span', { className: 'adm-pill adm-pill--accent', text: '推荐' })
                : null,
              entry.data.year
                ? el('span', { className: 'adm-pill adm-pill--plain', text: entry.data.year })
                : null,
              el('span', {
                className: 'adm-pill adm-pill--plain',
                text: entry.data.pdf ? 'PDF' : '无 PDF',
              }),
            ),
            el('h2', { text: entry.data.title }),
            entry.data.description
              ? el('p', {
                  className: 'adm-entry-card__description',
                  text: entry.data.description,
                })
              : null,
            el(
              'div',
              { className: 'adm-entry-card__meta' },
              el('code', { text: entry.path }),
              entry.data.author
                ? el('span', { text: `作者: ${entry.data.author}` })
                : null,
              el('span', { text: `PDF: ${entry.data.pdf ?? '未上传'}` }),
              el('span', { text: `slug: ${effectiveEntrySlug(entry)}` }),
              ...(entry.data.tags ?? []).map((item) =>
                el('span', { className: 'adm-tag', text: item }),
              ),
            ),
          ),
          el('div', { className: 'adm-entry-card__actions' }, editButton, deleteButton),
        );
      }),
    );
  };

  const searchInput = textInput(state.booksQuery, {
    placeholder: '搜索书名、作者、简介、标签或 slug',
    type: 'search',
  });
  searchInput.addEventListener('input', () => {
    state.booksQuery = searchInput.value;
    renderList();
  });
  const statusSelect = selectInput(state.booksStatus, [
    { value: 'all', label: '全部状态' },
    { value: 'published', label: '仅已发布' },
    { value: 'draft', label: '仅草稿' },
  ]);
  statusSelect.addEventListener('change', () => {
    state.booksStatus = statusSelect.value as AppState['booksStatus'];
    renderList();
  });

  container.replaceChildren(
    el(
      'div',
      { className: 'adm-view' },
      pageHeader(
        'BOOKS / PDF LIBRARY',
        '书籍',
        '上传 PDF、维护书籍介绍与封面。修改先进入待提交队列，可统一提交一次后发布到书架。',
        [newButton],
      ),
      renderPendingPanel('book'),
      el(
        'div',
        { className: 'adm-filter-bar' },
        el('label', { className: 'adm-filter-bar__search' }, searchInput),
        el('label', { className: 'adm-filter-bar__select' }, statusSelect),
      ),
      listHost,
    ),
  );
  renderList();
}

function startAdmin(): void {
  root = document.getElementById('admin-app');

  if (!root) {
    return;
  }

  if (window.top !== window.self) {
    root.replaceChildren(
      el(
        'main',
        { className: 'adm-blocked' },
        el(
          'div',
          { className: 'adm-login-card', attrs: { role: 'alert' } },
          el('p', { className: 'adm-kicker', text: 'FRAME PROTECTION' }),
          el('h2', { text: '内容工作台不能在嵌入框架中打开' }),
          el('p', {
            className: 'adm-login-card__description',
            text: '为防止令牌输入界面被第三方页面伪装，请直接在浏览器地址栏打开后台页面。',
          }),
        ),
      ),
    );
    return;
  }

  const base = root.dataset.base || '/';
  state.base = base.endsWith('/') ? base : `${base}/`;
  window.addEventListener('beforeunload', (event) => {
    if (hasUnsavedWork()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  renderLogin();
}

export { startAdmin };
