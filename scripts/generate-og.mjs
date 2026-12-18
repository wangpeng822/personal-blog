import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const profile = JSON.parse(
  await readFile(path.join(rootDir, 'src', 'data', 'profile.json'), 'utf8'),
);
const outputDir = path.join(rootDir, 'public');
const outputPath = path.join(outputDir, 'og-default.png');
const escapeXml = (value) =>
  String(value).replace(
    /[<>&"']/g,
    (character) =>
      ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        '"': '&quot;',
        "'": '&apos;',
      })[character],
  );

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2551ff"/>
      <stop offset="1" stop-color="#1734c7"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1035" cy="118" r="108" fill="#d9ff57"/>
  <circle cx="1080" cy="440" r="84" fill="#ff7061"/>
  <circle cx="865" cy="330" r="178" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="2"/>
  <circle cx="865" cy="330" r="118" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="2"/>
  <text x="1025" y="420" fill="#ffffff" fill-opacity=".08" font-family="Arial Black, Arial, sans-serif" font-size="310" font-weight="900" letter-spacing="-24" text-anchor="middle">${escapeXml(profile.initials)}</text>
  <g transform="translate(76 94)">
    <rect x="0" y="0" width="52" height="4" fill="#d9ff57"/>
    <text x="72" y="9" fill="#ffffff" font-family="Consolas, monospace" font-size="19" font-weight="700" letter-spacing="3">PERSONAL BLOG / EST. ${escapeXml(profile.since)}</text>
  </g>
  <text x="76" y="284" fill="#ffffff" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="96" font-weight="700" letter-spacing="-4">代码是媒介，作品是表达。</text>
  <rect x="76" y="354" width="190" height="70" rx="35" fill="#d9ff57"/>
  <text x="171" y="401" fill="#101114" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="28" font-weight="700" text-anchor="middle">保持好奇</text>
  <rect x="282" y="354" width="190" height="70" rx="35" fill="none" stroke="#ffffff" stroke-opacity=".5" stroke-width="2"/>
  <text x="377" y="401" fill="#ffffff" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="28" font-weight="700" text-anchor="middle">持续创造</text>
  <line x1="76" y1="520" x2="735" y2="520" stroke="#ffffff" stroke-opacity=".24" stroke-width="2"/>
  <text x="76" y="566" fill="#ffffff" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="26" font-weight="700">${escapeXml(profile.name)} · ${escapeXml(profile.role)}</text>
  <text x="1124" y="566" fill="#d9ff57" font-family="Consolas, monospace" font-size="18" font-weight="700" letter-spacing="2" text-anchor="end">${escapeXml(profile.englishName.toUpperCase())} / BLOG</text>
</svg>
`;

await mkdir(outputDir, { recursive: true });
await sharp(Buffer.from(svg)).png().toFile(outputPath);
console.log(`Generated ${outputPath}`);
