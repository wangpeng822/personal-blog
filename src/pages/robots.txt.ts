import type { APIContext } from 'astro';
import { withBase } from '../lib/url';

export function GET(context: APIContext) {
  const site = context.site ?? new URL('https://your-username.github.io');
  const sitemapUrl = new URL(withBase('/sitemap-index.xml'), site).toString();
  const adminPath = withBase('/admin/');

  return new Response(
    [
      'User-agent: *',
      'Allow: /',
      `Disallow: ${adminPath}`,
      '',
      `Sitemap: ${sitemapUrl}`,
      '',
    ].join('\n'),
    {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
    },
  );
}
