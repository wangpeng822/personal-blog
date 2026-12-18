import { profile } from '../data/profile';

export interface NavItem {
  label: string;
  href: string;
  match: 'exact' | 'prefix';
}

export const SITE = {
  name: profile.name,
  wordmark: `${profile.name}.`,
  title: `${profile.name} · ${profile.role}`,
  description: `${profile.name}的个人博客：记录本地优先、系统设计、TypeScript 与独立开发的工程实践，同时展示精选项目与个人经历。`,
  language: 'zh-CN',
  locale: 'zh_CN',
  themeColor: '#2551ff',
  defaultOgImage: '/og-default.png',
  email: profile.email,
  sections: {
    blog: '技术文章与长期思考',
    projects: '从想法到产品的完整作品',
    books: '可以在线阅读与收藏的 PDF 书籍',
    about: '关于代码、作品与生活',
  },
} as const;

export const NAV_ITEMS: NavItem[] = [
  { label: '首页', href: '/', match: 'exact' },
  { label: '文章', href: '/blog/', match: 'prefix' },
  { label: '项目', href: '/projects/', match: 'prefix' },
  { label: '书籍', href: '/books/', match: 'prefix' },
  { label: '关于', href: '/about/', match: 'prefix' },
];
