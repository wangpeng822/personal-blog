import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getCollection } from 'astro:content';
import { SITE } from '../config/site';
import { profile } from '../data/profile';
import { getPublishedPosts } from '../lib/content';
import { withBase } from '../lib/url';

export async function GET(context: APIContext) {
  const allPosts = await getCollection('posts');
  const posts = getPublishedPosts(allPosts).slice(0, 20);
  const site = context.site ?? new URL('https://your-username.github.io');
  const siteHome = new URL(withBase('/'), site);

  return rss({
    title: SITE.title,
    description: SITE.description,
    site: siteHome.toString(),
    trailingSlash: true,
    customData: `<language>${SITE.language}</language>`,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: new URL(withBase(`/blog/${post.id}/`), siteHome).toString(),
      author: `${profile.email} (${profile.name})`,
      categories: post.data.tags,
    })),
  });
}
