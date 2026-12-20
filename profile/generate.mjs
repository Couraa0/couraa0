import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CARDS_DIR = path.join(ROOT, 'cards');
const STATS_CACHE = path.join(__dirname, 'stats.json');
const ASSETS_PATH = path.join(__dirname, 'assets.json');
const OFFLINE = process.argv.includes('--offline');

const GUTTER = 8;
const GUTTER_Y = 8;
const R = { card: 36, pad: 20, tile: 16, chip: 6 };

const PAL = {
  ink: '#121212',
  paper: '#F4F1EA',
  blue: '#4100F5',
  cobalt: '#2563EB',
  sky: '#38BDF8',
  lime: '#CDF564',
  pink: '#F573A0',
  orange: '#FF6B3D',
  violet: '#6D3BFF',
  lavender: '#C9B8FF',
  teal: '#2DD4BF',
  emerald: '#10B981',
};

const THEMES = {
  light: {
    name: 'light',
    surface: '#F5F4F0',
    stroke: '#E4E2DA',
    tile: '#FFFFFF',
    text: '#121212',
    muted: '#55534E',
    faint: '#8A877F',
    accentText: PAL.blue,
    accentAlt: '#0F766E',
  },
  dark: {
    name: 'dark',
    surface: '#161616',
    stroke: '#2A2A2A',
    tile: '#1F1F1F',
    text: '#F4F1EA',
    muted: '#A8A59E',
    faint: '#77746E',
    accentText: PAL.lime,
    accentAlt: PAL.teal,
  },
};

const CYCLE = [PAL.blue, PAL.pink, PAL.violet, PAL.lime, PAL.teal, PAL.orange];

const LANG_COLORS = {
  TypeScript: '#3178C6',
  PHP: '#777BB4',
  Java: '#F89820',
  CSS: '#38BDF8',
  Dart: '#00B4AB',
  JavaScript: '#F7DF1E',
  Python: '#3776AB',
  Go: '#00ADD8',
  HTML: '#E34F26',
  Blade: '#FF2D20',
};

const KEYFRAMES = `
.rise{animation:rise .7s cubic-bezier(.2,.8,.2,1) both}
.fade{animation:fade .8s ease-out both}
.pop{transform-box:fill-box;transform-origin:center;animation:pop .7s cubic-bezier(.3,1.35,.5,1) both}
.spin{transform-box:fill-box;transform-origin:center;animation:spin .9s cubic-bezier(.2,.8,.2,1) both}
.drift{animation:drift .9s cubic-bezier(.2,.8,.2,1) both}
.sweep{transform-box:fill-box;transform-origin:left;animation:sweep .9s cubic-bezier(.2,.8,.2,1) both}
.grow{transform-box:fill-box;transform-origin:bottom;animation:grow .75s cubic-bezier(.2,.8,.2,1) both}
.float{animation:float 7s ease-in-out infinite alternate}
.pulse{transform-box:fill-box;transform-origin:center;animation:pulse 2.4s ease-out infinite}
.shine{animation:shine 1.2s cubic-bezier(.4,0,.2,1) both}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes spin{from{opacity:0;transform:rotate(-40deg) scale(.6)}to{opacity:1;transform:none}}
@keyframes drift{from{opacity:0;transform:translate(24px,-16px)}to{opacity:1;transform:none}}
@keyframes sweep{from{transform:scaleX(0)}to{transform:none}}
@keyframes grow{from{transform:scaleY(0)}to{transform:none}}
@keyframes float{from{transform:translate(0,0)}to{transform:translate(6px,-8px)}}
@keyframes pulse{0%{opacity:.6;transform:scale(1)}70%,100%{opacity:0;transform:scale(2.6)}}
@keyframes shine{from{transform:translateX(0)}to{transform:translateX(var(--to))}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

const FONT_DISPLAY = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const FONT_BODY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const FONT_MONO = '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const n2 = (v) => +Number(v).toFixed(2);

let clipUid = 0;
const nextId = (prefix) => `${prefix}${++clipUid}`;

function approxWidth(str, size, mono = false) {
  const factor = mono ? 0.61 : 0.54;
  return Math.ceil(String(str).length * size * factor);
}

function truncateText(str, max) {
  const s = String(str || '');
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function wrapLines(str, maxChars, maxLines = 2) {
  const words = String(str || '').trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length <= maxChars) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:\s]*$/, '') + '…';
  }
  return lines;
}

// Apple continuous-curvature rectangle ("squircle")
function sqPath(x, y, w, h, r) {
  if (r >= Math.min(w, h) / 2 - 0.01) {
    const c = Math.min(w, h) / 2;
    return w >= h
      ? `M${n2(x + c)} ${n2(y)}H${n2(x + w - c)}A${n2(c)} ${n2(c)} 0 0 1 ${n2(x + w - c)} ${n2(y + h)}H${n2(x + c)}A${n2(c)} ${n2(c)} 0 0 1 ${n2(x + c)} ${n2(y)}Z`
      : `M${n2(x)} ${n2(y + c)}A${n2(c)} ${n2(c)} 0 0 1 ${n2(x + w)} ${n2(y + c)}V${n2(y + h - c)}A${n2(c)} ${n2(c)} 0 0 1 ${n2(x)} ${n2(y + h - c)}Z`;
  }
  const a = Math.min(r * 1.25, w / 2, h / 2);
  const k = a * 0.09;
  const X = x + w;
  const Y = y + h;
  return (
    `M${n2(x + a)} ${n2(y)}H${n2(X - a)}C${n2(X - k)} ${n2(y)} ${n2(X)} ${n2(y + k)} ${n2(X)} ${n2(y + a)}` +
    `V${n2(Y - a)}C${n2(X)} ${n2(Y - k)} ${n2(X - k)} ${n2(Y)} ${n2(X - a)} ${n2(Y)}` +
    `H${n2(x + a)}C${n2(x + k)} ${n2(Y)} ${n2(x)} ${n2(Y - k)} ${n2(x)} ${n2(Y - a)}` +
    `V${n2(y + a)}C${n2(x)} ${n2(y + k)} ${n2(x + k)} ${n2(y)} ${n2(x + a)} ${n2(y)}Z`
  );
}

function sq(x, y, w, h, { r = R.tile, fill = 'none', stroke, sw = 1, opacity, cls = '', style = '' } = {}) {
  const rr = r === 'pill' ? h / 2 : r;
  return `<path d="${sqPath(x, y, w, h, rr)}" fill="${fill}"${
    stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ''
  }${opacity != null ? ` fill-opacity="${opacity}"` : ''}${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''}/>`;
}

function txt(x, y, str, { mono = false, display = false, size = 14, weight = 500, fill, anchor = 'start', opacity = 1, cls = '', delay, ls } = {}) {
  const fam = mono ? FONT_MONO : display ? FONT_DISPLAY : FONT_BODY;
  const style = delay != null ? ` style="animation-delay:${delay.toFixed(2)}s"` : '';
  const tracking = ls != null ? ls : display ? -0.025 * size : mono ? 0.04 * size : 0;
  return `<text x="${n2(x)}" y="${n2(y)}" font-family="${esc(fam)}" font-size="${size}" font-weight="${weight}" letter-spacing="${n2(tracking)}" fill="${fill}"${
    anchor !== 'start' ? ` text-anchor="${anchor}"` : ''
  }${opacity !== 1 ? ` fill-opacity="${opacity}"` : ''}${cls ? ` class="${cls}"` : ''}${style}>${esc(str)}</text>`;
}

function pill(x, y, str, { fill, color, stroke, size = 10.5, h = 24, mono = true, padX = 11, cls = '', delay } = {}) {
  const s = String(str);
  const w = approxWidth(s, size, mono) + padX * 2;
  const style = delay != null ? ` style="animation-delay:${delay.toFixed(2)}s"` : '';
  const inner =
    sq(x, y, w, h, { r: 'pill', fill, stroke }) +
    txt(x + padX, y + h / 2 + size * 0.35, s, { mono, size, weight: 700, fill: color });
  return { w, markup: cls ? `<g class="${cls}"${style}>${inner}</g>` : inner };
}

function sparkle(cx, cy, r, fill, cls = 'spin', delay = 0.4) {
  const k = n2(r * 0.22);
  const d = `M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
  return `<path d="${d}" fill="${fill}" class="${cls}" style="animation-delay:${delay.toFixed(2)}s"/>`;
}

function arrowBadge(x, y, { fill, color, s = 26, cls = 'pop', delay = 0.2 } = {}) {
  const cx = n2(x + s / 2);
  const cy = n2(y + s / 2);
  const d = `M${n2(cx - 4)} ${n2(cy + 4)}L${n2(cx + 4)} ${n2(cy - 4)}M${n2(cx - 2)} ${n2(cy - 4)}H${n2(cx + 4)}V${n2(cy + 2)}`;
  return `<g class="${cls}" style="animation-delay:${delay.toFixed(2)}s">${sq(x, y, s, s, { r: 'pill', fill })}<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}

function rings(cx, cy, r0, stroke, count = 3, step = 14, sw = 1.2, opacity = 0.2) {
  let out = '';
  for (let i = 0; i < count; i++) {
    out += `<circle cx="${cx}" cy="${cy}" r="${r0 + i * step}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${opacity}"/>`;
  }
  return out;
}

function grain(w, h, opacity = 0.04, seed = 7) {
  const id = nextId('gr');
  return `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${seed}" result="n"/><feColorMatrix type="saturate" values="0" in="n" result="g"/><feComponentTransfer in="g"><feFuncA type="linear" slope="${opacity}"/></feComponentTransfer></filter><rect width="${w}" height="${h}" filter="url(#${id})" style="pointer-events:none"/>`;
}

function capsule(cx, cy, w, h, angle, fill, opacity = 1, cls = '') {
  return `<g transform="rotate(${angle} ${cx} ${cy})"${cls ? ` class="${cls}"` : ''}>${sq(cx - w / 2, cy - h / 2, w, h, { r: 'pill', fill, opacity })}</g>`;
}

function block(cx, cy, s, angle, fill, opacity = 1, r = 18, cls = '') {
  return `<g transform="rotate(${angle} ${cx} ${cy})"${cls ? ` class="${cls}"` : ''}>${sq(cx - s / 2, cy - s / 2, s, s, { r, fill, opacity })}</g>`;
}

function squiggle(x, y, scale = 1, stroke = '#FFFFFF', sw = 4, opacity = 0.35) {
  return `<g transform="translate(${x} ${y}) scale(${scale})" opacity="${opacity}"><path d="M0 16 Q16 0 32 16 T64 16 T96 16 T128 16" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/></g>`;
}

function dots(x, y, cols = 4, rows = 3, gap = 10, r = 2, fill = '#FFFFFF', opacity = 0.25) {
  let out = '';
  for (let r0 = 0; r0 < rows; r0++) {
    for (let c0 = 0; c0 < cols; c0++) {
      out += `<circle cx="${x + c0 * gap}" cy="${y + r0 * gap}" r="${r}" fill="${fill}" fill-opacity="${opacity}"/>`;
    }
  }
  return out;
}

function ringArc(cx, cy, r, frac, { color, track = '#00000022', sw = 6 } = {}) {
  const c = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(1, frac)) * c;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${track}" stroke-width="${sw}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${n2(filled)} ${n2(c)}" transform="rotate(-90 ${cx} ${cy})"/>`;
}

const SOCIAL_PATHS = {
  github: 'M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.27-1.68-1.27-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.75 1.18 1.75 1.18 1.02 1.75 2.68 1.24 3.33.95.1-.74.4-1.24.72-1.53-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.16 1.18a10.9 10.9 0 0 1 5.76 0c2.19-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.35.78 1.05.78 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z',
  linkedin: 'M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0Z',
  instagram: 'M12 2.16c3.2 0 3.58.01 4.85.07 3.25.15 4.77 1.69 4.92 4.92.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.15 3.23-1.66 4.77-4.92 4.92-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-3.26-.15-4.77-1.7-4.92-4.92-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85C2.38 3.92 3.9 2.38 7.15 2.23 8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 2.7.27.27 2.7.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.2 4.36 2.62 6.78 6.98 6.98 1.28.06 1.69.07 4.95.07s3.67-.01 4.95-.07c4.35-.2 6.78-2.62 6.98-6.98.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.2-4.35-2.62-6.78-6.98-6.98C15.67.01 15.26 0 12 0Zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.41-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88Z',
  portfolio: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.93 6h-3.17a14.4 14.4 0 0 0-1.48-3.64A8.03 8.03 0 0 1 18.93 8ZM12 4.04c.93 1.2 1.68 2.52 2.13 3.96H9.87c.45-1.44 1.2-2.76 2.13-3.96ZM4.26 14a7.8 7.8 0 0 1 0-4h3.58a15.3 15.3 0 0 0-.14 2c0 .68.05 1.35.14 2H4.26Zm.81 2h3.17c.36 1.32.86 2.54 1.48 3.64A8.03 8.03 0 0 1 5.07 16Zm3.17-8H5.07a8.03 8.03 0 0 1 4.65-3.64A14.4 14.4 0 0 0 8.24 8ZM12 19.96c-.93-1.2-1.68-2.52-2.13-3.96h4.26c-.45 1.44-1.2 2.76-2.13 3.96ZM14.48 14H9.52a13.4 13.4 0 0 1-.17-2c0-.68.06-1.35.17-2h4.96c.11.65.17 1.32.17 2s-.06 1.35-.17 2Zm-.2 5.64c.62-1.1 1.12-2.32 1.48-3.64h3.17a8.03 8.03 0 0 1-4.65 3.64ZM16.16 14c.09-.65.14-1.32.14-2s-.05-1.35-.14-2h3.58a7.8 7.8 0 0 1 0 4h-3.58Z',
  email: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v.51l8 5 8-5V6H4Zm0 12h16V8.86l-7.47 4.67a1 1 0 0 1-1.06 0L4 8.86V18Z',
  whatsapp: 'M12 2a10 10 0 0 0-8.66 15l-1.3 4.74 4.86-1.28A10 10 0 1 0 12 2Zm5.43 14.12c-.23.64-1.34 1.22-1.84 1.3-.49.08-.95.36-3.19-.52-2.7-1.06-4.42-3.79-4.55-3.97-.13-.18-1.09-1.45-1.09-2.77s.69-1.97.94-2.23c.24-.27.53-.34.71-.34h.51c.17 0 .39-.06.61.47.23.54.77 1.88.84 2.02.07.13.11.29.02.47-.09.18-.13.29-.27.45-.13.15-.28.34-.4.46-.13.13-.27.27-.12.53.16.27.69 1.14 1.48 1.84 1.02.91 1.88 1.19 2.15 1.33.27.13.43.11.58-.07.16-.18.67-.78.85-1.05.18-.27.36-.22.6-.13.25.09 1.56.74 1.83.87.27.13.45.2.51.31.07.11.07.64-.16 1.28Z',
  bio: 'M10.59 13.41a2 2 0 0 1 0-2.82l3.18-3.18a4 4 0 0 1 5.66 5.66l-1.41 1.41a1 1 0 1 1-1.42-1.41l1.42-1.42a2 2 0 1 0-2.83-2.82l-3.18 3.18a2 2 0 0 1-2.82 0h.4Zm2.82-2.82a2 2 0 0 1 0 2.82l-3.18 3.18a4 4 0 0 1-5.66-5.66l1.41-1.41a1 1 0 0 1 1.42 1.41l-1.42 1.42a2 2 0 0 0 2.83 2.82l3.18-3.18a2 2 0 0 1 2.82 0h-.4Z',
  coura: 'M12 2l2.1 5.9L20 10l-5.9 2.1L12 18l-2.1-5.9L4 10l5.9-2.1L12 2Zm7 13l1.05 2.95L23 19l-2.95 1.05L19 23l-1.05-2.95L15 19l2.95-1.05L19 15ZM5 3l.8 2.2L8 6l-2.2.8L5 9l-.8-2.2L2 6l2.2-.8L5 3Z',
};

function brandIcon(key, x, y, size, fill) {
  const d = SOCIAL_PATHS[key] || SOCIAL_PATHS.portfolio;
  const s = n2(size / 24);
  return `<g transform="translate(${n2(x)} ${n2(y)}) scale(${s})"><path d="${d}" fill="${fill}"/></g>`;
}

function svgCard(w, h, body, title, { bg, stroke, decor = '' }) {
  clipUid = 0;
  const W = w + GUTTER * 2;
  const H = h + GUTTER_Y * 2;
  const card = sqPath(0, 0, w, h, R.card);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>${KEYFRAMES}</style>
<defs><clipPath id="card"><path d="${card}"/></clipPath></defs>
<g transform="translate(${GUTTER} ${GUTTER_Y})">
<path d="${card}" fill="${bg}"${stroke ? ` stroke="${stroke}" stroke-width="1"` : ''}/>
<g clip-path="url(#card)">${decor}</g>
${body}
</g>
</svg>`;
}

const readJson = async (filePath, fallback = null) => {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (err) {
    if (fallback !== null) return fallback;
    throw err;
  }
};

async function fetchStats(profile) {
  const fallback = await readJson(STATS_CACHE, {});
  if (OFFLINE && fallback.totalContributions != null) {
    return fallback;
  }

  const publicHeaders = { 'User-Agent': 'Couraa0-Bento-Profile' };
  const ghHeaders = process.env.GITHUB_TOKEN
    ? { ...publicHeaders, Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
    : publicHeaders;

  try {
    const signal = AbortSignal.timeout(15000);
    const [userRes, reposRes, contribRes] = await Promise.all([
      fetch(`https://api.github.com/users/${profile.username}`, { headers: ghHeaders, signal }),
      fetch(`https://api.github.com/users/${profile.username}/repos?per_page=100&sort=pushed`, { headers: ghHeaders, signal }),
      fetch(`https://github-contributions-api.jogruber.de/v4/${profile.username}`, { headers: publicHeaders, signal }),
    ]);

    const user = userRes.ok ? await userRes.json() : null;
    const reposRaw = reposRes.ok ? await reposRes.json() : null;
    const contribRaw = contribRes.ok ? await contribRes.json() : null;

    const ownRepos = Array.isArray(reposRaw)
      ? reposRaw.filter((r) => !r.fork)
      : fallback.ownRepos || [];

    const langMap = {};
    for (const r of ownRepos) {
      if (r.language) {
        langMap[r.language] = (langMap[r.language] || 0) + (r.size || 1);
      }
    }
    const langTotal = Object.values(langMap).reduce((a, b) => a + b, 0) || 1;
    const languages = Object.entries(langMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, bytes]) => ({
        name,
        pct: Math.max(1, Math.round((bytes / langTotal) * 100)),
        color: LANG_COLORS[name] || PAL.sky,
      }));

    const topRepos = ownRepos
      .filter((r) => r.name.toLowerCase() !== profile.username.toLowerCase())
      .slice(0, 6)
      .map((r) => ({
        name: r.name,
        desc:
          r.description ||
          profile.repoDescriptions?.[r.name] ||
          `Software repository built with ${r.language || 'modern web tools'}.`,
        lang: r.language || 'Code',
        stars: r.stargazers_count || 0,
        url: r.html_url || `https://github.com/${profile.username}/${r.name}`,
        updated: String(r.pushed_at || '').slice(0, 10),
      }));

    const yearlyTotals = contribRaw?.total || fallback.yearlyTotals || { 2025: 76, 2026: 630 };
    const totalContributions = Object.values(yearlyTotals).reduce((a, b) => a + Number(b || 0), 0);
    const currentYear = String(new Date().getFullYear());
    const currentYearContributions = yearlyTotals[currentYear] ?? yearlyTotals['2026'] ?? 630;

    const todayStr = new Date().toISOString().slice(0, 10);
    const allDays = (Array.isArray(contribRaw?.contributions) ? contribRaw.contributions : [])
      .filter((d) => d && d.date && d.date <= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date));
    const recentGrid = allDays.slice(-140).map((d) => d.level || 0);

    // 12-month bars (chronological last 12 months up to current month)
    const monthBuckets = {};
    for (const d of allDays) {
      if (!d.date) continue;
      const ym = d.date.slice(0, 7);
      monthBuckets[ym] = (monthBuckets[ym] || 0) + Number(d.count || 0);
    }
    const nowDt = new Date();
    const mNames = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    const monthly = [];
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(nowDt.getUTCFullYear(), nowDt.getUTCMonth() - i, 1));
      const ym = dt.toISOString().slice(0, 7);
      monthly.push({
        ym,
        label: mNames[dt.getUTCMonth()],
        count: monthBuckets[ym] || 0,
      });
    }

    // Last 365 days streaks, activeDays & 7-day weekday distribution [Sun..Sat]
    const last365 = allDays.slice(-365);
    const weekday = [0, 0, 0, 0, 0, 0, 0];
    let activeDays = 0;
    let longestStreak = 0;
    let run = 0;
    for (const d of last365) {
      const c = Number(d.count || 0);
      if (c > 0) {
        activeDays++;
        run++;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
      if (d.date) {
        const wd = new Date(d.date + 'T00:00:00Z').getUTCDay();
        weekday[wd] += c;
      }
    }
    let currentStreak = 0;
    for (let i = last365.length - 1; i >= 0; i--) {
      if (Number(last365[i].count || 0) > 0) currentStreak++;
      else if (i < last365.length - 1) break;
    }

    const liveRepoCount = user?.public_repos || (Array.isArray(reposRaw) && ownRepos.length ? ownRepos.length : null);
    const nextSnapshot = {
      publicRepos: liveRepoCount || fallback.publicRepos || 29,
      followers: user?.followers ?? fallback.followers ?? 7,
      totalContributions: totalContributions || fallback.totalContributions || 706,
      currentYearContributions,
      yearlyTotals,
      languages: languages.length ? languages : fallback.languages,
      topRepos: topRepos.length ? topRepos : fallback.topRepos,
      recentGrid: recentGrid.length ? recentGrid : fallback.recentGrid || [],
      monthly,
      weekday,
      activeDays,
      longestStreak,
      currentStreak,
      generatedAt: new Date().toISOString(),
    };

    await writeFile(STATS_CACHE, JSON.stringify(nextSnapshot, null, 2) + '\n', 'utf8');
    return nextSnapshot;
  } catch (err) {
    console.warn('Using cached stats.json fallback:', err.message);
    return fallback;
  }
}

// ============================================================================
// BENTO SVG CARDS
// ============================================================================

function drawHero(profile, stats, assets) {
  const w = 884;
  const h = 420;
  const P = 40;

  // Concentric right-side halo + Apple Wrapped geometry + Rakha portrait cutout
  const cx = 716;
  const cy = 238;
  const avatarDataUri = assets?.avatar?.dataUri || '';
  const portClipId = nextId('portrait');
  const shineClipId = nextId('shineclip');
  const shineGradId = nextId('shinegrad');
  const fadeGradId = nextId('fadegrad');

  const decor = [
    `<circle cx="760" cy="128" r="158" fill="${PAL.blue}" fill-opacity="0.48" class="fade"/>`,
    `<circle cx="${cx}" cy="${cy}" r="118" fill="${PAL.lime}" class="pop" style="animation-delay:0.08s"/>`,
    rings(cx, cy, 134, PAL.paper, 3, 16, 1.2, 0.16),
    `<g transform="rotate(-14 585 330)">${sq(535, 280, 100, 100, { r: 24, fill: PAL.blue, opacity: 0.9, cls: 'pop' })}</g>`,
    `<circle cx="884" cy="420" r="145" fill="${PAL.pink}" fill-opacity="0.88" class="drift"/>`,
    sparkle(826, 304, 22, PAL.paper, 'spin', 0.45),
    `<defs>
      <clipPath id="${portClipId}"><circle cx="${cx}" cy="${cy}" r="114"/></clipPath>
      <linearGradient id="${fadeGradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="68%" stop-color="${PAL.ink}" stop-opacity="0"/>
        <stop offset="100%" stop-color="${PAL.ink}" stop-opacity="0.35"/>
      </linearGradient>
    </defs>`,
    avatarDataUri
      ? `<g clip-path="url(#${portClipId})" class="fade" style="animation-delay:0.15s">
           <image href="${avatarDataUri}" x="${cx - 116}" y="${cy - 114}" width="232" height="232" preserveAspectRatio="xMidYMin slice"/>
           <rect x="${cx - 118}" y="${cy - 118}" width="236" height="236" fill="url(#${fadeGradId})"/>
         </g>
         <circle cx="${cx}" cy="${cy}" r="116" fill="none" stroke="${PAL.lime}" stroke-width="2.5" stroke-opacity="0.85"/>`
      : '',
  ].join('');

  // Stacked huge display name + diagonal shimmer on second line (like ilramdhan/ilramdhan)
  const firstLine = profile.firstName || 'M. Rakha';
  const secondLine = profile.lastName || 'Syamputra';
  const y1 = 122;
  const y2 = 186;
  const secondText = txt(P - 2, y2, secondLine, {
    display: true,
    size: 62,
    weight: 800,
    fill: PAL.lime,
  });

  // Top-right pulsing OPEN TO WORK badge
  const avText = profile.status.toUpperCase();
  const avW = approxWidth(avText, 10.5, true) + 38;
  const avX = w - P - avW;
  const avMarkup =
    `<g class="pop" style="animation-delay:0.25s">` +
    sq(avX, P - 6, avW, 28, { r: 'pill', fill: PAL.lime }) +
    `<circle cx="${avX + 16}" cy="${P + 8}" r="4" fill="${PAL.ink}"/>` +
    `<circle class="pulse" style="animation-delay:1.1s" cx="${avX + 16}" cy="${P + 8}" r="4" fill="${PAL.ink}"/>` +
    txt(avX + 27, P + 12, avText, { mono: true, size: 10.5, weight: 700, fill: PAL.ink }) +
    `</g>`;

  // Role & live telemetry pills row
  const roles = ['Web Dev @ PT Metland Tbk', 'Co-Founder @ Tixchain.id', `UNSIKA GPA ${profile.metrics.gpa}`];
  let px = P;
  const rolePills = roles
    .map((role, idx) => {
      const p = pill(px, 286, role, {
        fill: '#232328',
        color: PAL.paper,
        stroke: '#36363E',
        size: 11.5,
        h: 28,
        mono: false,
        padX: 13,
        cls: 'rise',
        delay: 0.32 + idx * 0.06,
      });
      px += p.w + 8;
      return p.markup;
    })
    .join('');

  // Bottom pinned metadata bar
  const metaY = h - P + 4;
  const metaItems = [
    profile.location,
    profile.portfolioUrl.replace(/^https?:\/\//, ''),
    `${stats.publicRepos} public repos`,
  ];
  let mx = P;
  const metaMarkup = metaItems
    .map((item, i) => {
      let s = '';
      if (i > 0) {
        s += `<circle cx="${mx + 6}" cy="${metaY - 4}" r="2" fill="${PAL.lime}"/>`;
        mx += 18;
      }
      s += txt(mx, metaY, item, { mono: true, size: 11.5, weight: 600, fill: '#C9C6BF', cls: 'fade', delay: 0.45 });
      mx += approxWidth(item, 11.5, true) + 6;
      return s;
    })
    .join('');

  const body = [
    txt(P, P + 12, `GITHUB.COM/${profile.username.toUpperCase()}`, { mono: true, size: 11, weight: 700, fill: PAL.lime, cls: 'rise' }),
    avMarkup,
    txt(P - 2, y1, firstLine, { display: true, size: 62, weight: 800, fill: PAL.paper, cls: 'rise', delay: 0.08 }),
    `<defs>
      <linearGradient id="${shineGradId}" x1="0" x2="1">
        <stop offset="0" stop-color="#fff" stop-opacity="0"/>
        <stop offset="0.5" stop-color="#fff" stop-opacity="0.85"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="${shineClipId}">${secondText}</clipPath>
    </defs>
    <g class="rise" style="animation-delay:0.14s">
      ${secondText}
      <g clip-path="url(#${shineClipId})">
        <rect class="shine" style="--to:520px;animation-delay:0.85s" x="-140" y="${y2 - 62}" width="120" height="76" fill="url(#${shineGradId})" transform="skewX(-18)"/>
      </g>
    </g>`,
    txt(P, 228, profile.headline, { display: true, size: 22, weight: 700, fill: PAL.paper, cls: 'rise', delay: 0.2 }),
    txt(P, 254, truncateText(profile.subheadline, 58), { size: 14, weight: 500, fill: '#C9C6BF', cls: 'rise', delay: 0.25 }),
    rolePills,
    metaMarkup,
  ].join('');

  return svgCard(w, h, body, `${profile.name} — ${profile.headline}`, {
    bg: PAL.ink,
    stroke: '#242429',
    decor,
  });
}

function drawStats(profile, stats) {
  const w = 434;
  const h = 492;
  const P = 28;
  const decor = [
    `<circle cx="388" cy="64" r="118" fill="${PAL.violet}" fill-opacity="0.55" class="float"/>`,
    capsule(396, 446, 132, 42, -24, PAL.lime, 0.16),
    `<circle cx="46" cy="466" r="78" fill="${PAL.pink}" fill-opacity="0.16"/>`,
    rings(378, 66, 36, '#FFFFFF', 3, 14, 1.1, 0.14),
    sparkle(386, 52, 13, PAL.lime, 'spin', 0.35),
    grain(w, h, 0.035, 11),
  ].join('');

  const liveBadge = pill(w - P - 88, 24, 'LIVE DATA', {
    fill: '#3000B8',
    color: PAL.lime,
    stroke: '#7A52FF',
    size: 9.5,
    h: 22,
    padX: 10,
  });

  // 12-Month contribution bar chart
  const monthly = Array.isArray(stats.monthly) && stats.monthly.length === 12
    ? stats.monthly
    : ['M', 'J', 'J', 'A', 'S', 'O', 'N', 'D', 'J', 'F', 'M', 'A'].map((label, idx) => ({
        label,
        count: idx >= 8 ? Math.round(stats.currentYearContributions / 4) : 12,
      }));
  const maxMonth = Math.max(1, ...monthly.map((m) => m.count));
  const peakIdx = monthly.reduce((best, m, i) => (m.count >= monthly[best].count ? i : best), 0);
  const chartBaseY = 266;
  const maxBarH = 78;
  const barsMarkup = monthly
    .map((m, i) => {
      const bx = P + i * 32.3;
      const bh = m.count > 0 ? Math.max(10, Math.round((m.count / maxMonth) * maxBarH)) : 5;
      const by = chartBaseY - bh;
      const isPeak = i === peakIdx;
      const fill = isPeak ? PAL.lime : m.count > 0 ? '#9D80FF' : '#5828FF';
      const delay = 0.15 + i * 0.03;
      return [
        `<rect x="${n2(bx)}" y="${by}" width="22" height="${bh}" rx="6" fill="${fill}" fill-opacity="${m.count > 0 ? '0.96' : '0.45'}" class="grow" style="animation-delay:${delay.toFixed(2)}s"/>`,
        isPeak && m.count > 0
          ? txt(bx + 11, by - 6, String(m.count), { mono: true, size: 8.5, weight: 800, fill: PAL.lime, anchor: 'middle' })
          : '',
        txt(bx + 11, chartBaseY + 16, m.label, { mono: true, size: 9.5, weight: isPeak ? 800 : 600, fill: isPeak ? PAL.lime : '#CFC6FF', anchor: 'middle' }),
      ].join('');
    })
    .join('');

  // 2x3 translucent telemetry grid
  const tiles = [
    { val: String(stats.publicRepos), lbl: 'PUBLIC REPOS' },
    { val: String(stats.currentYearContributions), lbl: '2026 COMMITS' },
    { val: profile.metrics.shippedProjects, lbl: 'SHIPPED APPS' },
    { val: profile.metrics.awardsAndCerts, lbl: 'AWARDS & CERTS' },
    { val: profile.metrics.gpa, lbl: 'GPA UNSIKA' },
    { val: String(stats.followers ?? 7), lbl: 'FOLLOWERS' },
  ];

  const tileGrid = tiles
    .map((c, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const tx = P + col * 129;
      const ty = 304 + row * 84;
      const accentVal = idx === 1 || idx === 4 ? PAL.lime : PAL.paper;
      return [
        sq(tx, ty, 120, 74, { r: 16, fill: '#3200C4', stroke: '#7B54FF', cls: 'rise', delay: 0.22 + idx * 0.04 }),
        txt(tx + 14, ty + 38, c.val, { display: true, size: 24, weight: 800, fill: accentVal }),
        txt(tx + 14, ty + 58, c.lbl, { mono: true, size: 8.8, weight: 700, fill: '#D7CEFF' }),
      ].join('');
    })
    .join('');

  const body = [
    txt(P, 40, '01 // GITHUB TELEMETRY', { mono: true, size: 11, weight: 700, fill: '#DCD6FF' }),
    liveBadge.markup,
    txt(P, 108, `${stats.totalContributions}+`, { display: true, size: 58, weight: 800, fill: PAL.paper, cls: 'rise', delay: 0.06 }),
    txt(P, 132, 'Total GitHub Contributions (2025 - 2026)', { size: 13, weight: 600, fill: '#E2DCFF' }),
    txt(P, 166, '12-MONTH VELOCITY', { mono: true, size: 9.5, weight: 700, fill: PAL.lime }),
    txt(w - P, 166, `PEAK: ${monthly[peakIdx]?.count ?? 0}/MO`, { mono: true, size: 9.5, weight: 700, fill: '#D7CEFF', anchor: 'end' }),
    barsMarkup,
    tileGrid,
  ].join('');

  return svgCard(w, h, body, `GitHub Stats: ${stats.totalContributions}+ contributions & ${stats.publicRepos} repositories`, {
    bg: PAL.blue,
    stroke: '#581EFF',
    decor,
  });
}

function drawActivity(stats) {
  const w = 434;
  const h = 492;
  const P = 28;
  const activeDays = stats.activeDays || 82;
  const longestStreak = stats.longestStreak || 14;
  const currentStreak = stats.currentStreak || 3;

  const decor = [
    `<circle cx="388" cy="52" r="96" fill="${PAL.blue}" fill-opacity="0.1"/>`,
    capsule(44, 468, 128, 36, 18, PAL.paper, 0.35),
    squiggle(292, 438, 0.85, PAL.blue, 3.5, 0.22),
    sparkle(312, 40, 11, PAL.blue, 'spin', 0.38),
    grain(w, h, 0.03, 19),
  ].join('');

  const persona = pill(P, 54, 'PRODUCT BUILDER', {
    fill: PAL.ink,
    color: PAL.lime,
    size: 9.5,
    h: 22,
    padX: 11,
    cls: 'pop',
    delay: 0.14,
  });

  // Circular active days progress gauge
  const ringCx = 374;
  const ringCy = 66;
  const progressGauge = [
    ringArc(ringCx, ringCy, 28, activeDays / 365, { color: PAL.blue, track: '#A7D23D', sw: 6 }),
    txt(ringCx, ringCy + 5, String(activeDays), { display: true, size: 17, weight: 800, fill: PAL.ink, anchor: 'middle' }),
    txt(ringCx, ringCy + 42, `${Math.round((activeDays / 365) * 100)}% YR`, { mono: true, size: 8.8, weight: 700, fill: '#2E3A12', anchor: 'middle' }),
  ].join('');

  // 20-week diagonal-cascade heatmap (140 days = 20 cols x 7 rows)
  const rawGrid = stats.recentGrid && stats.recentGrid.length ? stats.recentGrid : Array(140).fill(1);
  const grid = rawGrid.length >= 140 ? rawGrid.slice(-140) : Array(140 - rawGrid.length).fill(0).concat(rawGrid);
  const cols = 20;
  const rows = 7;
  const cellSize = 13;
  const gap = 6;
  const startX = P;
  const startY = 196;
  const levelColors = ['#B5DF48', '#83BA27', PAL.blue, '#29009E', PAL.ink];

  let cells = '';
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const idx = c * rows + r;
      const lvl = grid[idx] ?? 0;
      const x = startX + c * (cellSize + gap);
      const y = startY + r * (cellSize + gap);
      const delay = 0.08 + (c + r) * 0.012;
      cells += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.5" fill="${levelColors[Math.min(4, lvl)]}" fill-opacity="${lvl === 0 ? '0.62' : '0.96'}" class="fade" style="animation-delay:${delay.toFixed(2)}s"/>`;
    }
  }

  // 7-day Weekday Rhythm bar chart
  const wdLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const wdCounts = Array.isArray(stats.weekday) && stats.weekday.length === 7
    ? stats.weekday
    : [58, 102, 114, 126, 118, 96, 92];
  const wdMax = Math.max(1, ...wdCounts);
  const wdPeak = wdCounts.reduce((b, v, i) => (v >= wdCounts[b] ? i : b), 0);
  const wdBaseY = 446;
  const wdMaxH = 66;
  const wdBars = wdCounts
    .map((cnt, i) => {
      const bx = P + i * 55.5;
      const bh = cnt > 0 ? Math.max(10, Math.round((cnt / wdMax) * wdMaxH)) : 6;
      const by = wdBaseY - bh;
      const isPeak = i === wdPeak;
      const fill = isPeak ? PAL.blue : '#121212';
      const op = isPeak ? 1 : 0.24 + (cnt / wdMax) * 0.45;
      return [
        `<rect x="${n2(bx)}" y="${by}" width="44" height="${bh}" rx="10" fill="${fill}" fill-opacity="${n2(op)}" class="grow" style="animation-delay:${(0.2 + i * 0.04).toFixed(2)}s"/>`,
        isPeak
          ? txt(bx + 22, by - 6, String(cnt), { mono: true, size: 8.8, weight: 800, fill: PAL.blue, anchor: 'middle' })
          : '',
        txt(bx + 22, wdBaseY + 18, wdLabels[i], { mono: true, size: 10, weight: isPeak ? 800 : 700, fill: isPeak ? PAL.blue : '#2E3A12', anchor: 'middle' }),
      ].join('');
    })
    .join('');

  const body = [
    txt(P, 40, 'SHIPPING CADENCE', { mono: true, size: 11, weight: 700, fill: '#2E3A12' }),
    persona.markup,
    progressGauge,
    txt(P, 134, `${longestStreak}d`, { display: true, size: 54, weight: 800, fill: PAL.ink, cls: 'rise', delay: 0.08 }),
    txt(P + approxWidth(`${longestStreak}d`, 54, false) + 8, 120, 'longest streak', { display: true, size: 18, weight: 800, fill: PAL.ink }),
    txt(P + approxWidth(`${longestStreak}d`, 54, false) + 8, 138, `Current: ${currentStreak}d · ${stats.currentYearContributions} commits in 2026`, { size: 12, weight: 600, fill: '#2E3A12' }),
    txt(P, 182, '20-WEEK CONTRIBUTION MATRIX', { mono: true, size: 9.5, weight: 700, fill: '#2E3A12' }),
    txt(w - P, 182, `${activeDays} ACTIVE DAYS`, { mono: true, size: 9.5, weight: 700, fill: PAL.blue, anchor: 'end' }),
    cells,
    txt(P, 356, 'WEEKDAY RHYTHM', { mono: true, size: 9.5, weight: 700, fill: '#2E3A12' }),
    txt(w - P, 356, `PEAK DAY: ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][wdPeak]}`, { mono: true, size: 9.5, weight: 700, fill: PAL.blue, anchor: 'end' }),
    wdBars,
  ].join('');

  return svgCard(w, h, body, `Shipping activity: ${longestStreak}d longest streak & ${stats.currentYearContributions} commits in 2026`, {
    bg: PAL.lime,
    stroke: '#B5E042',
    decor,
  });
}

function drawLanguages(stats) {
  const w = 884;
  const h = 248;
  const P = 34;
  const langs = stats.languages || [];
  const SER = [PAL.lime, PAL.pink, PAL.orange, PAL.teal, PAL.paper, PAL.lavender];

  const decor = [
    `<circle cx="776" cy="52" r="136" fill="${PAL.blue}" fill-opacity="0.45" class="float"/>`,
    `<circle cx="848" cy="212" r="76" fill="${PAL.pink}" fill-opacity="0.72"/>`,
    capsule(648, 28, 112, 34, -18, PAL.lime, 0.2),
    dots(774, 152, 5, 3, 12, 2.2, PAL.paper, 0.25),
    sparkle(826, 46, 14, PAL.lime, 'spin', 0.35),
    grain(w, h, 0.035, 29),
  ].join('');

  const top = langs[0] || { name: 'TypeScript', pct: 55 };
  const topWidth = approxWidth(top.name, 52, false);

  const badge = pill(P + topWidth + 116, 72, `${langs.length} LANGUAGES · POLYGLOT`, {
    fill: '#5023DE',
    color: PAL.paper,
    stroke: '#8B68FF',
    size: 9.5,
    h: 24,
    padX: 11,
  });

  const barW = w - P * 2;
  const barX = P;
  const barY = 140;
  const barH = 24;
  const cid = nextId('langbar');

  let curX = barX;
  const totalPct = langs.reduce((a, l) => a + l.pct, 0) || 100;
  const segs = langs
    .map((l, i) => {
      const segW = i === langs.length - 1 ? barX + barW - curX : Math.max(14, Math.round((l.pct / totalPct) * barW));
      const rect = `<rect x="${curX}" y="${barY}" width="${segW}" height="${barH}" fill="${SER[i % SER.length]}"/>`;
      curX += segW;
      return rect;
    })
    .join('');

  let lx = P;
  const swatches = langs
    .map((l, idx) => {
      const col = SER[idx % SER.length];
      const textStr = `${l.name} ${l.pct}%`;
      const sw = [
        `<rect x="${lx}" y="188" width="12" height="12" rx="4" fill="${col}"/>`,
        txt(lx + 19, 198, l.name, { display: true, size: 13.5, weight: 700, fill: PAL.paper }),
        txt(lx + 24 + approxWidth(l.name, 13.5, false), 198, `${l.pct}%`, { mono: true, size: 11.5, weight: 700, fill: col }),
      ].join('');
      lx += approxWidth(textStr, 13.5, false) + 46;
      return sw;
    })
    .join('');

  const body = [
    txt(P, 38, 'TOP ENGINEERING LANGUAGES', { mono: true, size: 11, weight: 700, fill: '#E5DCFF' }),
    txt(P, 108, top.name, { display: true, size: 52, weight: 800, fill: PAL.paper, cls: 'rise' }),
    txt(P + topWidth + 14, 108, `${top.pct}%`, { display: true, size: 42, weight: 800, fill: PAL.lime, cls: 'rise', delay: 0.08 }),
    badge.markup,
    `<clipPath id="${cid}">${sq(barX, barY, barW, barH, { r: 12, fill: '#000' })}</clipPath>`,
    `<g clip-path="url(#${cid})" class="sweep">${segs}</g>`,
    swatches,
  ].join('');

  return svgCard(w, h, body, `Top languages: ${langs.map((l) => `${l.name} ${l.pct}%`).join(', ')}`, {
    bg: PAL.violet,
    stroke: '#7C4DFF',
    decor,
  });
}

function drawNow(profile, theme, assets) {
  const w = 884;
  const h = 180;
  const items = profile.now || [];
  const decor = [
    rings(854, 34, 24, theme.accentText, 3, 14, 1.1, 0.14),
    sparkle(838, 34, 9, PAL.lime, 'spin', 0.25),
  ].join('');

  const tiles = items
    .map((item, idx) => {
      const tx = 44 + idx * 276;
      const dotCol = [PAL.blue, PAL.pink, PAL.teal][idx % 3];
      const logoUri = assets?.orgLogos?.[item.logoKey];
      const cid = nextId('nowlogo');
      const logoNode = logoUri
        ? [
            `<clipPath id="${cid}">${sq(tx + 14, 70, 36, 36, { r: 10, fill: '#000' })}</clipPath>`,
            sq(tx + 14, 70, 36, 36, { r: 10, fill: '#FFFFFF', stroke: theme.stroke }),
            `<g clip-path="url(#${cid})"><image href="${logoUri}" x="${tx + 17}" y="73" width="30" height="30" preserveAspectRatio="xMidYMid meet"/></g>`,
          ].join('')
        : `<circle cx="${tx + 18}" cy="82" r="4.5" fill="${dotCol}"/>`;
      const textX = logoUri ? tx + 58 : tx + 30;
      const titleX = logoUri ? tx + 58 : tx + 16;

      return [
        sq(tx, 60, 264, 98, { r: 16, fill: theme.tile, stroke: theme.stroke, cls: 'rise', delay: idx * 0.06 }),
        logoNode,
        logoUri ? `<circle cx="${textX + 4}" cy="81" r="3.5" fill="${dotCol}"/>` : '',
        txt(logoUri ? textX + 13 : textX, 85, item.tag, { mono: true, size: 9.2, weight: 700, fill: theme.accentText }),
        txt(titleX, 104, truncateText(item.title, 24), { display: true, size: 14.2, weight: 800, fill: theme.text }),
        txt(tx + 14, 129, truncateText(item.subtitle, 34), { size: 11.2, weight: 600, fill: theme.muted }),
        txt(tx + 14, 147, truncateText(item.detail, 38), { mono: true, size: 9.2, fill: theme.faint }),
      ].join('');
    })
    .join('');

  const body = [
    sq(22, 24, 6, 132, { r: 3, fill: theme.accentText }),
    txt(44, 42, "NOW // WHAT I'M BUILDING & LEADING", { mono: true, size: 11, weight: 700, fill: theme.accentText }),
    txt(812, 42, 'LIVE · 2026', { mono: true, size: 10, weight: 700, fill: theme.faint, anchor: 'end' }),
    tiles,
  ].join('');

  return svgCard(w, h, body, 'What I am currently building and leading', {
    bg: theme.surface,
    stroke: theme.stroke,
    decor,
  });
}

function drawExperienceCard(profile, theme, assets) {
  const w = 434;
  const h = 424;
  const P = 24;
  const rows = (profile.experiences || []).slice(0, 4);
  const decor = [
    `<circle cx="412" cy="402" r="72" fill="${PAL.blue}" fill-opacity="0.1"/>`,
    block(388, 44, 46, 18, PAL.lime, 0.16, 12),
    rings(396, 396, 36, theme.accentText, 2, 16, 1, 0.12),
  ].join('');

  const timelineYStart = 120;
  const rowStep = 74;
  const spineX = 36;
  const spineEndY = timelineYStart + (rows.length - 1) * rowStep + 28;

  const spine = `<line x1="${spineX}" y1="${timelineYStart + 24}" x2="${spineX}" y2="${spineEndY}" stroke="${theme.stroke}" stroke-width="2" stroke-dasharray="4 3"/>`;

  const listMarkup = rows
    .map((e, idx) => {
      const ry = timelineYStart + idx * rowStep;
      const cy = ry + 30;
      const isCurrent = idx === 0;
      const nodeCol = isCurrent ? PAL.lime : [PAL.blue, PAL.pink, PAL.teal][idx % 3];
      const logoUri = assets?.orgLogos?.[e.logoKey];
      const cid = nextId('explogo');
      const logoNode = logoUri
        ? [
            `<clipPath id="${cid}">${sq(64, ry + 12, 38, 38, { r: 10, fill: '#000' })}</clipPath>`,
            sq(64, ry + 12, 38, 38, { r: 10, fill: '#FFFFFF', stroke: theme.stroke }),
            `<g clip-path="url(#${cid})"><image href="${logoUri}" x="67" y="${ry + 15}" width="32" height="32" preserveAspectRatio="xMidYMid meet"/></g>`,
          ].join('')
        : '';
      const textX = logoUri ? 112 : 70;

      const periodPill = pill(398 - approxWidth(e.period, 8.2, true) - 16, ry + 9, e.period, {
        fill: isCurrent ? PAL.blue : theme.surface,
        color: isCurrent ? PAL.lime : theme.muted,
        stroke: isCurrent ? PAL.blue : theme.stroke,
        size: 8.2,
        h: 18,
        padX: 7,
      });

      return [
        sq(54, ry, 356, 62, { r: 15, fill: theme.tile, stroke: theme.stroke, cls: 'rise', delay: idx * 0.06 }),
        isCurrent ? `<circle cx="${spineX}" cy="${cy}" r="7" fill="${PAL.lime}" class="pulse"/>` : '',
        `<circle cx="${spineX}" cy="${cy}" r="5.5" fill="${nodeCol}" stroke="${theme.surface}" stroke-width="2"/>`,
        logoNode,
        txt(textX, ry + 23, truncateText(e.role, 20), { display: true, size: 13.2, weight: 800, fill: theme.text }),
        txt(textX, ry + 40, truncateText(e.org, 28), { size: 11.2, weight: 700, fill: theme.accentAlt }),
        txt(textX, ry + 54, truncateText(e.note, 38), { mono: true, size: 9, fill: theme.faint }),
        periodPill.markup,
      ].join('');
    })
    .join('');

  const body = [
    txt(P, 36, 'EXPERIENCE TIMELINE', { mono: true, size: 10.5, weight: 700, fill: theme.accentText }),
    txt(P, 92, '3+', { display: true, size: 46, weight: 800, fill: theme.text, cls: 'rise' }),
    txt(P + 64, 72, 'yrs shipping products', { display: true, size: 16.5, weight: 800, fill: theme.text }),
    txt(P + 64, 91, 'Career, GovTech & Web3 Leadership', { size: 12, fill: theme.muted }),
    arrowBadge(384, 20, { fill: theme.tile, color: theme.text, s: 26 }),
    spine,
    listMarkup,
  ].join('');

  return svgCard(w, h, body, 'Career and Leadership Experience Timeline', {
    bg: theme.surface,
    stroke: theme.stroke,
    decor,
  });
}

function drawHonorsCard(profile, theme, assets) {
  const w = 434;
  const h = 424;
  const P = 24;
  const rows = (profile.honors || []).slice(0, 4);
  const rankTags = ['1ST', '2ND x2', 'TOP 10', 'HAKI'];
  const rankColors = [PAL.lime, PAL.pink, PAL.blue, PAL.teal];

  const decor = [
    block(392, 46, 54, 16, PAL.lavender, 0.25, 14),
    dots(356, 384, 4, 2, 10, 2, theme.accentText, 0.16),
    sparkle(386, 42, 11, PAL.lime, 'spin', 0.3),
  ].join('');

  const listMarkup = rows
    .map((item, idx) => {
      const ry = 120 + idx * 74;
      const badgeCol = rankColors[idx % rankColors.length];
      const darkText = [PAL.lime, PAL.pink, PAL.teal].includes(badgeCol);
      const tagStr = rankTags[idx % rankTags.length];
      const logoUri = assets?.orgLogos?.[item.logoKey];
      const extraUri = item.extraLogoKey ? assets?.orgLogos?.[item.extraLogoKey] : null;
      const cid1 = nextId('honlogo');
      const cid2 = nextId('honextra');

      const logoNode = logoUri
        ? [
            `<clipPath id="${cid1}">${sq(P + 10, ry + 12, 38, 38, { r: 10, fill: '#000' })}</clipPath>`,
            sq(P + 10, ry + 12, 38, 38, { r: 10, fill: '#FFFFFF', stroke: theme.stroke }),
            `<g clip-path="url(#${cid1})"><image href="${logoUri}" x="${P + 13}" y="${ry + 15}" width="32" height="32" preserveAspectRatio="xMidYMid meet"/></g>`,
            extraUri
              ? `<clipPath id="${cid2}"><circle cx="${P + 46}" cy="${ry + 46}" r="9"/></clipPath><circle cx="${P + 46}" cy="${ry + 46}" r="10" fill="#FFFFFF" stroke="${theme.tile}" stroke-width="1.5"/><g clip-path="url(#${cid2})"><image href="${extraUri}" x="${P + 37}" y="${ry + 37}" width="18" height="18" preserveAspectRatio="xMidYMid meet"/></g>`
              : '',
          ].join('')
        : '';

      return [
        sq(P, ry, 386, 62, { r: 15, fill: theme.tile, stroke: theme.stroke, cls: 'rise', delay: idx * 0.06 }),
        logoNode,
        txt(P + 58, ry + 26, truncateText(item.title, 31), { display: true, size: 12.6, weight: 800, fill: theme.text }),
        txt(P + 58, ry + 45, truncateText(item.issuer, 35), { size: 10.8, fill: theme.muted }),
        sq(346, ry + 11, 52, 19, { r: 'pill', fill: badgeCol }),
        txt(372, ry + 24, tagStr, { mono: true, size: 8.6, weight: 800, fill: darkText ? PAL.ink : PAL.paper, anchor: 'middle' }),
        txt(398, ry + 46, item.year, { mono: true, size: 9.5, weight: 700, fill: theme.accentText, anchor: 'end' }),
      ].join('');
    })
    .join('');

  const body = [
    txt(P, 36, 'HONORS & ACADEMIC', { mono: true, size: 10.5, weight: 700, fill: theme.accentText }),
    txt(P, 92, profile.metrics.gpa || '3.97', { display: true, size: 46, weight: 800, fill: theme.accentText, cls: 'rise' }),
    txt(P + 104, 72, '/ 4.00 GPA · UNSIKA', { display: true, size: 16.5, weight: 800, fill: theme.text }),
    txt(P + 104, 91, `${profile.metrics.awardsAndCerts || '31'} Awards, Honors & HAKI Copyrights`, { size: 12, fill: theme.muted }),
    arrowBadge(384, 20, { fill: theme.tile, color: theme.text, s: 26 }),
    listMarkup,
  ].join('');

  return svgCard(w, h, body, `Academic GPA ${profile.metrics.gpa} and National Awards`, {
    bg: theme.surface,
    stroke: theme.stroke,
    decor,
  });
}

function drawSectionHeader(num, title, subtitle, theme, shapeColor) {
  const w = 884;
  const h = 88;
  const decor = [
    capsule(794, 44, 130, 32, -12, shapeColor, 0.14),
    rings(850, 44, 28, shapeColor, 2, 14, 1.2, 0.18),
    dots(736, 30, 4, 3, 10, 1.8, theme.faint, 0.25),
  ].join('');

  const numPill = pill(858 - approxWidth(`${num} · ${subtitle}`, 10, true) - 24, 31, `${num} · ${subtitle}`, {
    fill: theme.tile,
    color: theme.text,
    stroke: theme.stroke,
    size: 10,
    h: 26,
    padX: 12,
    cls: 'fade',
    delay: 0.15,
  });

  const body = [
    sparkle(36, 44, 12, shapeColor, 'spin', 0.15),
    txt(62, 54, title, { display: true, size: 29, weight: 800, fill: theme.text, cls: 'rise' }),
    numPill.markup,
  ].join('');

  return svgCard(w, h, body, `${title} — ${subtitle}`, {
    bg: theme.surface,
    stroke: theme.stroke,
    decor,
  });
}

function drawProjectCard(proj, idx, theme, assets) {
  const w = 284;
  const h = 264;
  const P = 18;
  const banner = assets?.banners?.[proj.bannerKey]?.dataUri || '';
  const accent = CYCLE[idx % CYCLE.length];
  const darkInkOnAccent = [PAL.lime, PAL.pink, PAL.teal, PAL.orange].includes(accent);
  const bannerClipId = nextId('pbanner');
  const scrimGradId = nextId('pscrim');

  const bx = 10;
  const by = 10;
  const bw = w - 20;
  const bh = 114;
  const br = R.card - 10;

  const badge = pill(bx + 10, by + bh - 30, proj.badge, {
    fill: '#121212',
    color: PAL.lime,
    stroke: '#2E2E36',
    size: 8.5,
    h: 20,
    padX: 8,
  });

  const descLines = wrapLines(proj.desc, 35, 2);

  let cx = P;
  const my = h - 20;
  const chips = (proj.stack || [])
    .slice(0, 2)
    .map((s, sIdx) => {
      const el = txt(cx, my, s, { mono: true, size: 10, weight: 600, fill: sIdx === 0 ? theme.text : theme.faint });
      cx += approxWidth(s, 10, true) + 12;
      return el;
    })
    .join('');

  const livePill =
    sq(w - P - 52, my - 13, 52, 19, { r: 'pill', fill: accent }) +
    txt(w - P - 26, my, 'LIVE ↗', { mono: true, size: 8.8, weight: 800, fill: darkInkOnAccent ? PAL.ink : PAL.paper, anchor: 'middle' });

  const body = [
    `<defs>
      <clipPath id="${bannerClipId}">${sq(bx, by, bw, bh, { r: br, fill: '#000' })}</clipPath>
      <linearGradient id="${scrimGradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#000" stop-opacity="0.1"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0.58"/>
      </linearGradient>
    </defs>`,
    sq(bx, by, bw, bh, { r: br, fill: accent }),
    banner
      ? `<g clip-path="url(#${bannerClipId})" class="fade">
           <image href="${banner}" x="${bx}" y="${by}" width="${bw}" height="${bh}" preserveAspectRatio="xMidYMid slice"/>
           <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="url(#${scrimGradId})"/>
         </g>`
      : '',
    sq(bx, by, bw, bh, { r: br, fill: 'none', stroke: theme.stroke }),
    badge.markup,
    arrowBadge(bx + bw - 34, by + 10, { fill: '#121212', color: PAL.lime, s: 24 }),
    txt(P, 154, truncateText(proj.title, 22), { display: true, size: 18, weight: 800, fill: theme.text, cls: 'rise', delay: 0.08 }),
    txt(P, 178, descLines[0] || '', { size: 12, fill: theme.muted, cls: 'rise', delay: 0.12 }),
    descLines[1] ? txt(P, 196, descLines[1], { size: 12, fill: theme.muted, cls: 'rise', delay: 0.15 }) : '',
    chips,
    livePill,
  ].join('');

  return svgCard(w, h, body, `${proj.title}: ${proj.desc}`, {
    bg: theme.surface,
    stroke: theme.stroke,
  });
}

function drawRepoCard(repo, idx, theme) {
  const w = 284;
  const h = 152;
  const langColor = LANG_COLORS[repo.lang] || CYCLE[idx % CYCLE.length];
  const descLines = wrapLines(repo.desc, 35, 2);
  const decor = [
    `<circle cx="268" cy="18" r="44" fill="${langColor}" fill-opacity="0.1"/>`,
  ].join('');

  const langBadge = pill(18, 16, repo.lang, {
    fill: theme.tile,
    color: theme.text,
    stroke: theme.stroke,
    size: 9.5,
    h: 22,
    padX: 10,
  });

  const body = [
    langBadge.markup,
    `<circle cx="${18 + langBadge.w - 10}" cy="27" r="3" fill="${langColor}"/>`,
    arrowBadge(w - 42, 15, { fill: theme.tile, color: theme.text, s: 24 }),
    txt(18, 66, truncateText(repo.name, 20), { display: true, size: 18, weight: 800, fill: theme.text, cls: 'rise' }),
    txt(18, 89, descLines[0] || '', { size: 11.5, fill: theme.muted }),
    descLines[1] ? txt(18, 105, descLines[1], { size: 11.5, fill: theme.muted }) : '',
    `<line x1="18" y1="120" x2="${w - 18}" y2="120" stroke="${theme.stroke}" stroke-width="1"/>`,
    txt(18, 137, repo.stars > 0 ? `★ ${repo.stars} stars` : 'ACTIVE REPO', {
      mono: true,
      size: 9.2,
      weight: 700,
      fill: theme.accentText,
    }),
    txt(w - 18, 137, repo.updated || '2026', {
      mono: true,
      size: 9.2,
      weight: 600,
      fill: theme.faint,
      anchor: 'end',
    }),
  ].join('');

  return svgCard(w, h, body, `${repo.name} (${repo.lang})`, {
    bg: theme.surface,
    stroke: theme.stroke,
    decor,
  });
}

function drawStack(profile, theme, assets) {
  const w = 884;
  const h = 324;
  const themeIcons = assets?.techIcons?.[theme.name] || assets?.techIcons?.dark || {};
  const decor = [
    `<circle cx="848" cy="306" r="108" fill="${PAL.orange}" fill-opacity="0.22"/>`,
    rings(848, 306, 122, PAL.orange, 3, 18, 1.4, 0.24),
    sparkle(816, 42, 12, PAL.orange, 'spin', 0.25),
  ].join('');

  const groups = [
    {
      label: 'FRONTEND & MOBILE',
      sub: 'Type-safe UI & Native Apps',
      color: PAL.blue,
      icons: ['ts', 'js', 'react', 'nextjs', 'vue', 'flutter', 'tailwind', 'vite'],
      extras: [],
    },
    {
      label: 'BACKEND & SYSTEMS',
      sub: 'APIs, Enterprise & Microservices',
      color: PAL.lime,
      icons: ['laravel', 'nestjs', 'nodejs', 'express', 'go', 'php', 'java', 'py'],
      extras: [],
    },
    {
      label: 'DATA & CLOUD INFRA',
      sub: 'Relational DB, Edge & Containers',
      color: PAL.teal,
      icons: ['postgres', 'mysql', 'mongodb', 'sqlserver', 'supabase', 'docker', 'azure', 'cloudflare'],
      extras: [],
    },
    {
      label: 'TOOLS, AI & AGILE PM',
      sub: 'Automation, LLM & Product Ops',
      color: PAL.pink,
      icons: ['git', 'github', 'vscode', 'notion', 'figma', 'n8n', 'groq', 'ollama'],
      extras: [],
    },
  ];

  const coords = [
    { x: 24, y: 66 },
    { x: 450, y: 66 },
    { x: 24, y: 190 },
    { x: 450, y: 190 },
  ];

  const blocks = groups
    .map((group, idx) => {
      const { x, y } = coords[idx];
      const iconSize = 38;
      const iconGap = 10;
      let ix = x + 18;
      const iy = y + 51;

      const iconSvgs = group.icons
        .map((iconKey, iIdx) => {
          const ic = themeIcons[iconKey];
          const delay = 0.08 + idx * 0.05 + iIdx * 0.025;
          let node = '';
          if (ic && ic.inner) {
            node = `<g class="pop" style="animation-delay:${delay.toFixed(2)}s"><svg x="${ix}" y="${iy}" width="${iconSize}" height="${iconSize}" viewBox="${esc(ic.viewBox || '0 0 256 256')}">${ic.inner}</svg></g>`;
          } else {
            node = sq(ix, iy, iconSize, iconSize, { r: 10, fill: theme.surface, stroke: theme.stroke }) +
              txt(ix + iconSize / 2, iy + 22, iconKey.slice(0, 3).toUpperCase(), { mono: true, size: 9, weight: 800, fill: theme.text, anchor: 'middle' });
          }
          ix += iconSize + iconGap;
          return node;
        })
        .join('');

      const extraPills = group.extras
        .map((ext) => {
          const p = pill(ix + 2, iy + 6, ext, {
            fill: theme.surface,
            color: theme.text,
            stroke: theme.stroke,
            size: 9.2,
            h: 24,
            padX: 8,
          });
          ix += p.w + 6;
          return p.markup;
        })
        .join('');

      return [
        sq(x, y, 410, 110, { r: 18, fill: theme.tile, stroke: theme.stroke, cls: 'rise', delay: idx * 0.05 }),
        `<rect x="${x + 16}" y="${y + 18}" width="4" height="22" rx="2" fill="${group.color}"/>`,
        txt(x + 28, y + 30, group.label, { mono: true, size: 10.5, weight: 800, fill: theme.text }),
        txt(x + 394, y + 30, group.sub, { size: 10.5, fill: theme.faint, anchor: 'end' }),
        iconSvgs,
        extraPills,
      ].join('');
    })
    .join('');

  const body = [
    sparkle(34, 34, 10, PAL.orange, 'spin', 0.2),
    txt(52, 38, '04 // ARCHITECTURE & TOOLCHAIN', { mono: true, size: 11, weight: 700, fill: theme.accentText }),
    txt(792, 38, '32 VERIFIED TOOLS', { mono: true, size: 10, weight: 700, fill: theme.faint, anchor: 'end' }),
    blocks,
  ].join('');

  return svgCard(w, h, body, 'Tech Stack & Product Toolchain with SkillIcons', {
    bg: theme.surface,
    stroke: theme.stroke,
    decor,
  });
}

function drawSocialCard(item, theme, assets) {
  const w = 209;
  const h = 72;
  const couraUri = item.key === 'coura' ? assets?.orgLogos?.coura : null;
  const cid = nextId('coura');
  const iconMarkup = couraUri
    ? [
        `<clipPath id="${cid}"><circle cx="36" cy="36" r="21"/></clipPath>`,
        `<circle cx="36" cy="36" r="22" fill="#E0F2FE" stroke="${item.color}" stroke-width="1.5"/>`,
        `<g clip-path="url(#${cid})"><image href="${couraUri}" x="16" y="16" width="40" height="40" preserveAspectRatio="xMidYMid meet"/></g>`,
      ].join('')
    : `<circle cx="36" cy="36" r="22" fill="${item.color}"/>` + brandIcon(item.key, 26, 26, 20, '#FFFFFF');

  const body = [
    iconMarkup,
    txt(68, 33, item.label, { display: true, size: 15, weight: 800, fill: theme.text }),
    txt(68, 50, truncateText(item.handle, 17), { mono: true, size: 9.8, fill: theme.muted }),
    txt(w - 20, 41, '↗', { display: true, size: 14, weight: 800, fill: theme.faint, anchor: 'end' }),
  ].join('');

  return svgCard(w, h, body, `${item.label} — ${item.handle}`, {
    bg: theme.surface,
    stroke: theme.stroke,
  });
}

function drawFooter(profile) {
  const w = 884;
  const h = 250;
  const P = 42;
  const decor = [
    `<circle cx="792" cy="48" r="142" fill="${PAL.blue}" fill-opacity="0.44" class="float"/>`,
    `<circle cx="52" cy="236" r="88" fill="${PAL.lime}" fill-opacity="0.18"/>`,
    capsule(752, 186, 134, 42, -22, PAL.pink, 0.85, 'drift'),
    squiggle(662, 110, 1.05, PAL.orange, 4.5, 0.72),
    dots(738, 34, 5, 3, 12, 2.2, PAL.paper, 0.35),
    sparkle(826, 66, 18, PAL.paper, 'spin', 0.35),
    grain(w, h, 0.04, 43),
  ].join('');

  const body = [
    txt(P, 48, "LET'S COLLABORATE", { mono: true, size: 11, weight: 700, fill: PAL.lime }),
    txt(P, 112, "Let's build something", { display: true, size: 50, weight: 800, fill: PAL.paper, cls: 'rise', delay: 0.06 }),
    txt(P, 168, 'together.', { display: true, size: 52, weight: 800, fill: PAL.lime, cls: 'rise', delay: 0.12 }),
    txt(P, 212, `IT Project Manager · Fullstack Software Developer · ${profile.name} © 2026`, {
      size: 13,
      weight: 500,
      fill: '#C9C6BF',
    }),
  ].join('');

  return svgCard(w, h, body, 'Collaborate with M. Rakha Syamputra', {
    bg: PAL.ink,
    stroke: '#232836',
    decor,
  });
}

function drawCta(iconKey, label, sub, bg, fg, strokeCol) {
  const w = 284;
  const h = 60;
  const isLight = bg === PAL.lime;
  const badgeBg = isLight ? PAL.ink : PAL.lime;
  const badgeFg = isLight ? PAL.lime : PAL.ink;
  const body = [
    `<circle cx="32" cy="30" r="18" fill="${fg}" fill-opacity="0.14"/>`,
    brandIcon(iconKey, 23, 21, 18, fg),
    txt(60, 29, label, { display: true, size: 15.5, weight: 800, fill: fg }),
    txt(60, 46, sub, { mono: true, size: 9.8, weight: 600, fill: fg, opacity: 0.85 }),
    arrowBadge(w - 46, 15, { fill: badgeBg, color: badgeFg, s: 30 }),
  ].join('');
  return svgCard(w, h, body, `${label} — ${sub}`, { bg, stroke: strokeCol });
}

// ============================================================================
// MAIN GENERATOR
// ============================================================================

async function run() {
  const profile = await readJson(path.join(__dirname, 'profile.json'));
  const assets = await readJson(ASSETS_PATH, {});
  const stats = await fetchStats(profile);

  await mkdir(CARDS_DIR, { recursive: true });
  const written = new Set();

  const writeTile = async (file, svg) => {
    await writeFile(path.join(CARDS_DIR, file), svg, 'utf8');
    written.add(file);
  };

  // Signature (theme-independent) cards
  await writeTile('hero.svg', drawHero(profile, stats, assets));
  await writeTile('stats.svg', drawStats(profile, stats));
  await writeTile('activity.svg', drawActivity(stats));
  await writeTile('languages.svg', drawLanguages(stats));
  await writeTile('footer.svg', drawFooter(profile));
  await writeTile('cta-portfolio.svg', drawCta('portfolio', 'Portfolio', 'mrakha.my.id', PAL.lime, PAL.ink, '#B5E042'));
  await writeTile('cta-linkedin.svg', drawCta('linkedin', 'LinkedIn', '/in/rakha05', PAL.blue, '#FFFFFF', '#581EFF'));
  await writeTile('cta-email.svg', drawCta('email', 'Email', 'Gmail Direct', PAL.ink, PAL.paper, '#2E2E36'));

  // Adaptive (light / dark) Bento cards
  const socials = [
    { key: 'portfolio', label: 'Portfolio', handle: 'mrakha.my.id', url: profile.portfolioUrl, color: PAL.blue },
    { key: 'bio', label: 'Bio Hub', handle: 'bio.mrakha.my.id', url: profile.bioUrl, color: PAL.cobalt },
    { key: 'linkedin', label: 'LinkedIn', handle: '/in/rakha05', url: profile.linkedinUrl, color: '#0A66C2' },
    { key: 'github', label: 'GitHub', handle: '@Couraa0', url: profile.githubUrl, color: PAL.violet },
    { key: 'email', label: 'Email', handle: 'Gmail Direct', url: `mailto:${profile.email}`, color: PAL.orange },
    { key: 'whatsapp', label: 'WhatsApp', handle: '+62 878-7131-0560', url: profile.whatsappUrl, color: '#059669' },
    { key: 'instagram', label: 'Instagram', handle: '@couraa0', url: profile.instagramUrl, color: '#DB2777' },
    { key: 'coura', label: 'Coura AI', handle: 'AI Assistant', url: profile.portfolioUrl, color: '#0D9488' },
  ];

  for (const theme of Object.values(THEMES)) {
    const suffix = theme.name;
    await writeTile(`now-${suffix}.svg`, drawNow(profile, theme, assets));
    await writeTile(`experience-${suffix}.svg`, drawExperienceCard(profile, theme, assets));
    await writeTile(`honors-${suffix}.svg`, drawHonorsCard(profile, theme, assets));
    await writeTile(
      `h-projects-${suffix}.svg`,
      drawSectionHeader('02 // SHOWCASE', 'Featured projects', '24+ BUILDS ON MRAKHA.MY.ID', theme, PAL.lime)
    );
    for (let i = 0; i < profile.projects.length; i++) {
      const proj = profile.projects[i];
      await writeTile(`project-${proj.slug}-${suffix}.svg`, drawProjectCard(proj, i, theme, assets));
    }
    await writeTile(
      `h-repos-${suffix}.svg`,
      drawSectionHeader('03 // SHIPPED', 'Recently updated', `${stats.publicRepos} PUBLIC REPOS`, theme, PAL.teal)
    );
    for (let i = 0; i < (stats.topRepos || []).length; i++) {
      const repo = stats.topRepos[i];
      await writeTile(`repo-${i}-${suffix}.svg`, drawRepoCard(repo, i, theme));
    }
    await writeTile(`stack-${suffix}.svg`, drawStack(profile, theme, assets));
    await writeTile(
      `h-connect-${suffix}.svg`,
      drawSectionHeader('05 // CHANNELS', 'Connect', 'OPEN TO COLLABORATE', theme, PAL.blue)
    );
    for (const soc of socials) {
      await writeTile(`social-${soc.key}-${suffix}.svg`, drawSocialCard(soc, theme, assets));
    }
  }

  // Prune stale SVG tiles
  for (const file of await readdir(CARDS_DIR)) {
    if (!written.has(file)) {
      await rm(path.join(CARDS_DIR, file));
    }
  }

  // Generate README.md matching Bento Grid structure
  const adaptiveImg = (base, width, alt) =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="cards/${base}-dark.svg"><img src="cards/${base}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;

  const linkedAdaptive = (href, base, width, alt) =>
    `<a href="${esc(href)}">${adaptiveImg(base, width, alt)}</a>`;

  const topBento = [
    `<a href="${profile.portfolioUrl}"><img src="cards/stats.svg" width="50%" alt="GitHub Stats: ${stats.totalContributions}+ contributions"></a>`,
    `<a href="${profile.githubUrl}"><img src="cards/activity.svg" width="50%" alt="Always Shipping: ${stats.currentYearContributions} commits in 2026"></a>`,
    `<a href="${profile.githubUrl}?tab=repositories"><img src="cards/languages.svg" width="100%" alt="Top Engineering Languages"></a>`,
    linkedAdaptive(profile.portfolioUrl, 'now', '100%', 'Currently Building and Leading'),
    linkedAdaptive(`${profile.portfolioUrl}/experience`, 'experience', '50%', 'Career & Leadership Experience'),
    linkedAdaptive(`${profile.portfolioUrl}/achievements`, 'honors', '50%', 'Academic GPA 3.97 & National Honors'),
    adaptiveImg('h-projects', '100%', 'Featured projects'),
    ...profile.projects.map((p) => linkedAdaptive(p.url, `project-${p.slug}`, '33.33%', `${p.title} — ${p.desc}`)),
    linkedAdaptive(`${profile.githubUrl}?tab=repositories&sort=updated`, 'h-repos', '100%', 'Recently updated repositories'),
    ...(stats.topRepos || []).map((r, i) => linkedAdaptive(r.url, `repo-${i}`, '33.33%', `${r.name} repository`)),
    adaptiveImg('stack', '100%', 'Architecture and Toolchain'),
    adaptiveImg('h-connect', '100%', 'Connect with Muhammad Rakha Syamputra'),
    ...socials.map((s) => linkedAdaptive(s.url, `social-${s.key}`, '25%', `${s.label} — ${s.handle}`)),
  ].join('');

  const readme = `<!-- GENERATED by profile/generate.mjs — edit profile/profile.json then run: node profile/generate.mjs -->

<div align="center"><a href="${profile.portfolioUrl}"><img src="cards/hero.svg" width="100%" alt="${esc(profile.name)} — ${esc(profile.headline)}"></a></div>

<p align="center"><a href="${profile.githubUrl}"><img src="https://komarev.com/ghpvc/?username=${profile.username}&label=PROFILE%20VIEWS&color=CDF564&labelColor=121212&style=flat-square" alt="Profile views"></a></p>

<div align="center">${topBento}</div>

<details>
<summary><b>More GitHub stats &amp; activity</b></summary>
<br>
<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://streak-stats.demolab.com?user=${profile.username}&theme=github-dark-blue&hide_border=true&background=121212&ring=4100F5&fire=CDF564&currStreakLabel=CDF564&sideNums=FFFFFF&currStreakNum=FFFFFF&sideLabels=94A3B8&dates=64748B">
    <img src="https://streak-stats.demolab.com?user=${profile.username}&theme=default&hide_border=true&ring=4100F5&fire=4100F5&currStreakLabel=4100F5" width="72%" alt="GitHub Streak Stats">
  </picture>
  <br><br>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github-readme-activity-graph.vercel.app/graph?username=${profile.username}&theme=react-dark&hide_border=true&area=true&bg_color=121212&color=94A3B8&line=4100F5&point=CDF564">
    <img src="https://github-readme-activity-graph.vercel.app/graph?username=${profile.username}&theme=minimal&hide_border=true&area=true&bg_color=FFFFFF&color=121212&line=4100F5&point=4100F5" width="100%" alt="GitHub Contribution Activity Graph">
  </picture>
</div>
</details>

<div align="center"><a href="mailto:${profile.email}"><img src="cards/footer.svg" width="100%" alt="Let's build something impactful together"></a><a href="${profile.portfolioUrl}"><img src="cards/cta-portfolio.svg" width="33.33%" alt="Launch Portfolio"></a><a href="${profile.linkedinUrl}"><img src="cards/cta-linkedin.svg" width="33.33%" alt="Connect on LinkedIn"></a><a href="mailto:${profile.email}"><img src="cards/cta-email.svg" width="33.33%" alt="Send Direct Email"></a></div>
`;

  await writeFile(path.join(ROOT, 'README.md'), readme, 'utf8');
  console.log(`Generated ${written.size} Bento SVG cards + README.md cleanly!`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
