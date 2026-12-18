export type SocialIcon = 'github' | 'x' | 'mail' | 'rss';

export interface SocialLink {
  label: string;
  url: string;
  icon: SocialIcon;
  handle: string;
}

export interface FocusItem {
  label: string;
  value: string;
}

export interface TimelineItem {
  period: string;
  title: string;
  organization: string;
  description: string;
}

export interface ProfileData {
  name: string;
  englishName: string;
  initials: string;
  role: string;
  location: string;
  timezone: string;
  availability: string;
  since: string;
  email: string;
  avatar: string;
  shortBio: string;
  heroBio: string;
  aboutLead: string;
  aboutBio: string;
  skills: string[];
  focus: FocusItem[];
  timeline: TimelineItem[];
  socials: SocialLink[];
}

export interface AboutData {
  title: string;
}

export type ProjectType = 'product' | 'open-source' | 'experiment' | 'client';
export type ProjectStatus = 'live' | 'building' | 'archived';
export type ProjectAccent = 'blue' | 'lime' | 'coral' | 'lavender' | 'ink';
export type ProjectLinkMode = 'internal' | 'external';

export interface ProjectLinks {
  primary?: string;
  demo?: string;
  repo?: string;
  article?: string;
}

export interface PostData {
  slug?: string;
  title: string;
  description: string;
  pubDate: string;
  updatedDate?: string;
  tags: string[];
  featured: boolean;
  draft: boolean;
  cover?: string;
}

export interface ProjectData {
  slug?: string;
  title: string;
  summary: string;
  type: ProjectType;
  year: string;
  role: string;
  status: ProjectStatus;
  stack: string[];
  links?: ProjectLinks;
  featured: boolean;
  order?: number;
  accent: ProjectAccent;
  linkMode: ProjectLinkMode;
  highlights: string[];
  updatedDate?: string;
  draft: boolean;
  cover?: string;
}

export interface BookData {
  slug?: string;
  title: string;
  author?: string;
  description?: string;
  year?: string;
  tags?: string[];
  pdf?: string;
  featured: boolean;
  order?: number;
  updatedDate?: string;
  draft: boolean;
  cover?: string;
}

export type ExtraRecord = Record<string, unknown>;

export interface ContentEntry<T> {
  path: string;
  format: 'md' | 'mdx';
  data: T;
  body: string;
  source: string;
  extra: ExtraRecord;
}

export type CommitChange =
  | {
      action: 'put';
      path: string;
      content: string | Uint8Array;
      expectedSha: string | null;
    }
  | {
      action: 'delete';
      path: string;
      expectedSha: string;
    };

export interface LoadedTextFile {
  path: string;
  sha: string;
  content: string;
}

export interface RepositoryConnection {
  owner: string;
  repo: string;
  branch: string;
  defaultBranch: string;
  viewerLogin: string;
  headSha: string;
  treeSha: string;
  htmlUrl: string;
  files: Map<string, LoadedTextFile>;
}

export interface CommitResult {
  commitSha: string;
  commitUrl: string;
  actionsUrl: string;
  files: Map<string, LoadedTextFile>;
}
