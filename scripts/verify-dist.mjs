import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { basename, join, relative } from 'node:path';

const rootDir = process.cwd();
const distDir = join(rootDir, 'dist');
const errors = [];

function check(condition, message) {
  if (!condition) {
    errors.push(message);
  }
}

function read(filePath) {
  return readFileSync(filePath, 'utf8');
}

function walk(directory, extension) {
  if (!existsSync(directory)) {
    return [];
  }

  const files = [];

  for (const name of readdirSync(directory)) {
    const filePath = join(directory, name);

    if (statSync(filePath).isDirectory()) {
      files.push(...walk(filePath, extension));
    } else if (!extension || filePath.endsWith(extension)) {
      files.push(filePath);
    }
  }

  return files;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseContentEntries(collectionName) {
  const directory = join(rootDir, 'src', 'content', collectionName);

  return walk(directory)
    .filter((filePath) => /\.(?:md|mdx)$/i.test(filePath))
    .map((filePath) => {
      const source = read(filePath);
      const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
      const customSlug = frontmatter.match(/^slug:\s*(.+?)\s*$/m)?.[1];
      const cleanedSlug = customSlug?.replace(/^['"]|['"]$/g, '').trim();
      const pdf =
        frontmatter
          .match(/^pdf:\s*(.+?)\s*$/m)?.[1]
          ?.replace(/^['"]|['"]$/g, '')
          .trim() ?? '';
      const fallbackSlug = basename(filePath)
        .replace(/\.(?:md|mdx)$/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

      return {
        slug: cleanedSlug || fallbackSlug,
        draft: /^draft:\s*true\s*$/im.test(frontmatter),
        pdf,
      };
    });
}

function checkSameOriginUrls(text, context, origin, basePath) {
  const host = new URL(origin).host;
  const originPattern = new RegExp(
    `https?:\\/\\/${escapeRegExp(host)}[^\\s"'<>\\\\]+`,
    'g',
  );

  for (const match of text.matchAll(originPattern)) {
    const rawUrl = match[0].replace(/&amp;/g, '&').replace(/[),.;]+$/, '');

    try {
      const pathname = new URL(rawUrl).pathname;
      check(
        pathname.startsWith(basePath),
        `${context}: same-origin URL escapes base path: ${rawUrl}`,
      );
    } catch {
      check(false, `${context}: invalid same-origin URL: ${rawUrl}`);
    }
  }
}

if (!existsSync(distDir)) {
  console.error('dist/ 不存在，请先运行 npm run build。');
  process.exit(1);
}

const requiredFiles = [
  'index.html',
  '404.html',
  'blog/index.html',
  'projects/index.html',
  'books/index.html',
  'about/index.html',
  'tags/index.html',
  'search/index.html',
  'admin/index.html',
  'rss.xml',
  'robots.txt',
  'sitemap-index.xml',
  'sitemap-0.xml',
];

for (const file of requiredFiles) {
  check(existsSync(join(distDir, file)), `缺少构建产物：dist/${file}`);
}

const indexHtml = read(join(distDir, 'index.html'));
const basePath =
  indexHtml.match(/<html[^>]*\bdata-base="([^"]+)"/)?.[1] ?? '/';
check(
  basePath.startsWith('/') && basePath.endsWith('/'),
  `data-base 格式不正确：${basePath}`,
);

const posts = parseContentEntries('posts');
const projects = parseContentEntries('projects');
const books = parseContentEntries('books');
const publishedPosts = posts.filter((post) => !post.draft);
const publishedProjects = projects.filter((project) => !project.draft);
const publishedBooks = books.filter((book) => !book.draft);
const draftPosts = posts.filter((post) => post.draft);
const draftProjects = projects.filter((project) => project.draft);
const draftBooks = books.filter((book) => book.draft);

for (const post of publishedPosts) {
  check(
    existsSync(join(distDir, 'blog', post.slug, 'index.html')),
    `已发布文章缺少页面：${post.slug}`,
  );
}

for (const project of publishedProjects) {
  check(
    existsSync(join(distDir, 'projects', project.slug, 'index.html')),
    `已发布作品缺少页面：${project.slug}`,
  );
}

for (const book of publishedBooks) {
  const bookPagePath = join(distDir, 'books', book.slug, 'index.html');
  check(
    existsSync(bookPagePath),
    `已发布书籍缺少页面：${book.slug}`,
  );
  if (book.pdf) {
    check(
      book.pdf.startsWith('/files/books/'),
      `已发布书籍 PDF 路径无效：${book.slug}`,
    );
    if (book.pdf.startsWith('/files/books/')) {
      check(
        existsSync(join(distDir, book.pdf.slice(1))),
        `已发布书籍缺少 PDF 文件：${book.pdf}`,
      );
    }
  } else if (existsSync(bookPagePath)) {
    check(
      read(bookPagePath).includes('PDF 内容准备中'),
      `无 PDF 的书籍页面缺少准备中文案：${book.slug}`,
    );
  }
}

for (const post of draftPosts) {
  check(
    !existsSync(join(distDir, 'blog', post.slug, 'index.html')),
    `草稿文章不应生成生产页面：${post.slug}`,
  );
}

for (const project of draftProjects) {
  check(
    !existsSync(join(distDir, 'projects', project.slug, 'index.html')),
    `草稿作品不应生成生产页面：${project.slug}`,
  );
}

for (const book of draftBooks) {
  check(
    !existsSync(join(distDir, 'books', book.slug, 'index.html')),
    `草稿书籍不应生成生产页面：${book.slug}`,
  );
}

const robots = read(join(distDir, 'robots.txt'));
const sitemapUrlText = robots.match(/^Sitemap:\s*(https?:\/\/\S+)/m)?.[1];
check(Boolean(sitemapUrlText), 'robots.txt 缺少 Sitemap 地址');
check(
  robots.split(/\r?\n/).includes(`Disallow: ${basePath}admin/`),
  `robots.txt 应禁止收录后台路径：${basePath}admin/`,
);

let origin = '';
let siteBase = '';

if (sitemapUrlText) {
  const sitemapUrl = new URL(sitemapUrlText);
  origin = sitemapUrl.origin;
  siteBase = `${origin}${basePath}`;
  check(
    sitemapUrl.toString() === `${siteBase}sitemap-index.xml`,
    `robots.txt 的 Sitemap 地址未正确包含子路径：${sitemapUrl}`,
  );
}

const htmlFiles = walk(distDir, '.html');
const rootAttributePattern =
  /\s(?:href|src|action|content|data-bundle)="(\/[^"#?]*)/g;

function resolvesToBuildFile(pathname) {
  let decodedPath;

  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  const relativePath = decodedPath.slice(basePath.length).replace(/^\/+/, '');
  const directPath = join(distDir, relativePath);

  if (existsSync(directPath) && statSync(directPath).isFile()) {
    return true;
  }

  if (relativePath.endsWith('/')) {
    return existsSync(join(directPath, 'index.html'));
  }

  return (
    existsSync(join(directPath, 'index.html')) ||
    existsSync(`${directPath}.html`)
  );
}

for (const filePath of htmlFiles) {
  const file = relative(distDir, filePath).replaceAll('\\', '/');
  const html = read(filePath);

  for (const match of html.matchAll(rootAttributePattern)) {
    const url = match[1];

    if (url.startsWith('//')) {
      continue;
    }

    check(
      url.startsWith(basePath),
      `${file}: 根路径资源缺少部署前缀 ${basePath}：${url}`,
    );
  }

  const pagePath = `/${file.replace(/index\.html$/, '')}`;
  const localPageUrl = new URL(
    `${basePath.replace(/^\//, '')}${pagePath.replace(/^\//, '')}`,
    'https://verify.local/',
  );

  for (const tagMatch of html.matchAll(
    /<(?:a|link|script|img|source|iframe)\b[^>]*>/gi,
  )) {
    const tag = tagMatch[0];
    const rawAttribute = tag.match(/\s(?:href|src)="([^"]*)"/i)?.[1];

    if (!rawAttribute || rawAttribute.startsWith('//')) {
      continue;
    }

    const attribute = rawAttribute.replace(/&amp;/g, '&').trim();

    if (!attribute) {
      continue;
    }

    let resolved;

    if (/^[a-z][a-z\d+.-]*:/i.test(attribute)) {
      resolved = new URL(attribute);

      if (
        !['http:', 'https:'].includes(resolved.protocol) ||
        (origin && resolved.origin !== origin)
      ) {
        continue;
      }
    } else {
      resolved = new URL(attribute, localPageUrl);
    }

    check(
      resolved.pathname.startsWith(basePath),
      `${file}: 内部链接缺少部署前缀 ${basePath}：${rawAttribute}`,
    );

    if (resolved.pathname.startsWith(basePath)) {
      check(
        resolvesToBuildFile(resolved.pathname),
        `${file}: 内部链接目标不存在：${rawAttribute}`,
      );
    }
  }

  if (origin) {
    const metadataBlocks = [
      ...html.matchAll(/<link\b[^>]*>/gi),
      ...html.matchAll(/<meta\b[^>]*>/gi),
    ]
      .map((match) => match[0])
      .filter((tag) =>
        /(?:rel="(?:canonical|alternate|sitemap|icon)"|property="og:(?:url|image)"|name="twitter:image")/i.test(
          tag,
        ),
      )
      .join('\n');
    const structuredData = [
      ...html.matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi,
      ),
    ]
      .map((match) => match[1])
      .join('\n');

    checkSameOriginUrls(
      `${metadataBlocks}\n${structuredData}`,
      `${file} metadata`,
      origin,
      basePath,
    );
  }
}

const searchHtml = read(join(distDir, 'search', 'index.html'));
const expectedBundle = `${basePath}pagefind/`;
check(
  /<meta name="robots" content="noindex, nofollow"/.test(searchHtml),
  '搜索页应设置 noindex',
);

if (publishedPosts.length > 0) {
  check(
    searchHtml.includes(`data-bundle="${expectedBundle}"`),
    `搜索页 data-bundle 应为 ${expectedBundle}`,
  );
  check(
    !searchHtml.includes('data-pagefind-body'),
    '搜索页不应被 Pagefind 自身收录',
  );
} else {
  check(
    !searchHtml.includes('data-search-app'),
    '无已发布文章时搜索页不应加载搜索应用',
  );
  check(
    searchHtml.includes('还没有可搜索的文章'),
    '无已发布文章时搜索页应显示空状态',
  );
}

const notFoundHtml = read(join(distDir, '404.html'));
check(
  /<meta name="robots" content="noindex, nofollow"/.test(notFoundHtml),
  '404 页面应设置 noindex',
);

const adminHtml = read(join(distDir, 'admin', 'index.html'));
check(
  /<meta name="robots" content="noindex, nofollow"/.test(adminHtml),
  '后台页面应设置 noindex, nofollow',
);
check(
  adminHtml.includes("connect-src 'self' https://api.github.com") &&
    adminHtml.includes("script-src 'self'") &&
    adminHtml.includes("object-src 'none'") &&
    adminHtml.includes("base-uri 'self'") &&
    adminHtml.includes("form-action 'self'"),
  '后台生产页面应包含限定 GitHub API 的 CSP',
);
for (const scriptTag of adminHtml.match(/<script\b[^>]*>/gi) ?? []) {
  check(
    /\bsrc="[^"]+"/i.test(scriptTag),
    `后台生产页面不应包含内联脚本：${scriptTag}`,
  );
}

const rssXml = read(join(distDir, 'rss.xml'));
const channelLink = rssXml.match(/<link>([^<]+)<\/link>/)?.[1];
check(
  channelLink === siteBase,
  `RSS 频道链接应为 ${siteBase}，实际为 ${channelLink ?? '缺失'}`,
);

const rssItems = [...rssXml.matchAll(/<item>[\s\S]*?<\/item>/g)];
const expectedRssCount = Math.min(publishedPosts.length, 20);
check(
  rssItems.length === expectedRssCount,
  `RSS 应包含 ${expectedRssCount} 篇文章，实际为 ${rssItems.length}`,
);

for (const post of draftPosts) {
  check(
    !rssXml.includes(`/blog/${post.slug}/`),
    `RSS 不应收录草稿文章：${post.slug}`,
  );
}

if (origin) {
  checkSameOriginUrls(rssXml, 'rss.xml', origin, basePath);
}

const sitemapFiles = walk(distDir).filter((filePath) =>
  /sitemap(?:-\d+)?\.xml$/.test(basename(filePath)),
);
const sitemapText = sitemapFiles.map(read).join('\n');
const sitemapIndex = read(join(distDir, 'sitemap-index.xml'));

if (origin) {
  checkSameOriginUrls(sitemapText, 'sitemap XML', origin, basePath);

  for (const match of sitemapIndex.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    check(
      match[1].startsWith(siteBase),
      `sitemap-index.xml 地址缺少部署前缀：${match[1]}`,
    );
  }
}

for (const post of publishedPosts) {
  check(
    sitemapText.includes(`${siteBase}blog/${post.slug}/`),
    `sitemap 缺少已发布文章：${post.slug}`,
  );
}

for (const project of publishedProjects) {
  check(
    sitemapText.includes(`${siteBase}projects/${project.slug}/`),
    `sitemap 缺少已发布作品：${project.slug}`,
  );
}

for (const book of publishedBooks) {
  check(
    sitemapText.includes(`${siteBase}books/${book.slug}/`),
    `sitemap 缺少已发布书籍：${book.slug}`,
  );
}

for (const post of draftPosts) {
  check(
    !sitemapText.includes(`/blog/${post.slug}/`),
    `sitemap 不应收录草稿文章：${post.slug}`,
  );
}

for (const project of draftProjects) {
  check(
    !sitemapText.includes(`/projects/${project.slug}/`),
    `sitemap 不应收录草稿作品：${project.slug}`,
  );
}

for (const book of draftBooks) {
  check(
    !sitemapText.includes(`/books/${book.slug}/`),
    `sitemap 不应收录草稿书籍：${book.slug}`,
  );
}

check(
  !sitemapText.includes(`${siteBase}search/`),
  'sitemap 不应收录搜索页',
);
check(
  !sitemapText.includes(`${siteBase}admin/`) &&
    !sitemapText.includes('/admin/'),
  'sitemap 不应收录后台页面',
);
check(!sitemapText.includes('/404'), 'sitemap 不应收录 404 页面');

if (publishedPosts.length > 0) {
  const pagefindEntryPath = join(
    distDir,
    'pagefind',
    'pagefind-entry.json',
  );
  check(existsSync(pagefindEntryPath), '缺少 Pagefind 索引入口文件');

  if (existsSync(pagefindEntryPath)) {
    const entry = JSON.parse(read(pagefindEntryPath));
    const pageCount = Object.values(entry.languages ?? {}).reduce(
      (total, language) => total + Number(language.page_count ?? 0),
      0,
    );
    check(
      pageCount === publishedPosts.length,
      `Pagefind 应索引 ${publishedPosts.length} 篇已发布文章，实际为 ${pageCount}`,
    );
  }
} else {
  check(
    !existsSync(join(distDir, 'pagefind', 'pagefind-entry.json')),
    '无已发布文章时不应生成 Pagefind 索引',
  );
}

if (errors.length > 0) {
  console.error(`构建产物校验失败（${errors.length} 项）：`);

  for (const error of errors) {
    console.error(`- ${error}`);
  }

  process.exit(1);
}

console.log(
  `构建产物校验通过：${htmlFiles.length} 个 HTML 页面，${publishedPosts.length} 篇已发布文章，${publishedProjects.length} 个已发布作品，${publishedBooks.length} 本已发布书籍，部署路径 ${basePath}。`,
);
