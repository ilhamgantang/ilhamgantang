#!/usr/bin/env node

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '..');
const outputDarkPath = path.join(repoRoot, 'assets', 'quote-of-the-day.svg');
const outputLightPath = path.join(repoRoot, 'assets', 'quote-of-the-day-light.svg');

const quoteThemes = {
  dark: {
    prefix: 'qd',
    bgStart: '#141821',
    bgEnd: '#171C27',
    border: '#2A3244',
    divider: '#242B3B',
    goldStart: '#D4AF37',
    goldEnd: '#E5C76B',
    goldMuted: '#6E5A28',
    clockBg: '#0F131B',
    badgeBg: '#1C2230',
    badgeStroke: '#6E5A28',
    badgeText: '#E5C76B',
    quoteText: '#EDF2F7',
    authorText: '#E5C76B',
    mutedText: '#94A3B8'
  },
  light: {
    prefix: 'qdl',
    bgStart: '#F8FAFC',
    bgEnd: '#F1F5F9',
    border: '#CBD5E1',
    divider: '#E2E8F0',
    goldStart: '#B4861C',
    goldEnd: '#D4AF37',
    goldMuted: '#B4861C',
    clockBg: '#FFFFFF',
    badgeBg: '#FFFFFF',
    badgeStroke: '#D4AF37',
    badgeText: '#9A6F10',
    quoteText: '#0F172A',
    authorText: '#9A6F10',
    mutedText: '#64748B'
  }
};

/**
 * Escape special XML characters for safe SVG text interpolation.
 */
export function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Extract a GitHub Gist ID from a raw ID or gist.github.com URL.
 * Returns null for direct gist.githubusercontent.com raw URLs.
 */
export function extractGistId(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  if (/^https?:\/\/gist\.githubusercontent\.com\//i.test(trimmed)) {
    return null;
  }

  if (/^[0-9a-f]{8,64}$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsedUrl = new URL(trimmed);
    if (parsedUrl.hostname.toLowerCase() === 'gist.github.com') {
      const segments = parsedUrl.pathname.split('/').filter(Boolean);
      for (let i = segments.length - 1; i >= 0; i -= 1) {
        if (/^[0-9a-f]{8,64}$/i.test(segments[i])) {
          return segments[i];
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

function splitQuoteAndAuthor(line) {
  const emDashIdx = line.lastIndexOf(' — ');
  if (emDashIdx > 0) {
    return {
      quote: line.slice(0, emDashIdx).trim(),
      author: line.slice(emDashIdx + 3).trim()
    };
  }
  const commaIdx = line.indexOf(',');
  if (commaIdx > 0 && commaIdx <= 48) {
    const candidateAuthor = line.slice(0, commaIdx).trim();
    let candidateQuote = line.slice(commaIdx + 1).trim();
    if (candidateQuote.length >= 2 && candidateQuote.startsWith('"') && candidateQuote.endsWith('"')) {
      candidateQuote = candidateQuote.slice(1, -1).trim();
    }
    if (
      candidateAuthor &&
      candidateQuote &&
      !candidateAuthor.startsWith('"') &&
      !/[!?]/.test(candidateAuthor) &&
      candidateAuthor.split(/\s+/).length <= 6
    ) {
      return {
        quote: candidateQuote,
        author: candidateAuthor
      };
    }
  }
  const hyphenIdx = line.lastIndexOf(' - ');
  if (hyphenIdx > 0) {
    return {
      quote: line.slice(0, hyphenIdx).trim(),
      author: line.slice(hyphenIdx + 3).trim()
    };
  }
  return { quote: line.trim(), author: '' };
}

/**
 * Parse quotes from JSON string arrays, JSON object arrays, or plain text / Markdown lines.
 */
export function parseQuotesContent(rawContent, filename = '') {
  const text = String(rawContent || '').trim();
  if (!text) return [];

  const looksJson = filename.toLowerCase().endsWith('.json') || text.startsWith('[') || text.startsWith('{');
  if (looksJson) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.quotes) ? parsed.quotes : [];
      const normalized = list
        .map((entry) => {
          if (typeof entry === 'string') {
            return splitQuoteAndAuthor(entry);
          }
          if (entry && typeof entry === 'object') {
            const quoteText = String(entry.quote ?? entry.text ?? entry.content ?? '').trim();
            const authorText = String(entry.author ?? entry.by ?? '').trim();
            if (!quoteText) return null;
            return { quote: quoteText, author: authorText };
          }
          return null;
        })
        .filter((item) => item && item.quote);

      if (normalized.length > 0) {
        return normalized;
      }
    } catch {
      // Fall back to line-by-line parsing if content isn't valid JSON
    }
  }

  const lines = text.split(/\r?\n/);
  const quotes = [];
  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) continue;
    if (/^[-*_]{3,}$/.test(line)) continue;
    line = line.replace(/^(?:[-*>]\s+)+/, '').trim();
    if (!line) continue;
    const item = splitQuoteAndAuthor(line);
    if (item.quote) {
      quotes.push(item);
    }
  }
  return quotes;
}

/**
 * Deterministically select a quote based on the UTC calendar date.
 */
export function pickQuoteOfTheDay(quotes, dateObj = new Date()) {
  if (!Array.isArray(quotes) || quotes.length === 0) {
    return { quote: 'Keep brewing coffee and shipping code.', author: '' };
  }
  const utcDayNumber = Math.floor(
    Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth(), dateObj.getUTCDate()) / 86400000
  );
  const index = ((utcDayNumber % quotes.length) + quotes.length) % quotes.length;
  return quotes[index];
}

/**
 * Word-wrap text into lines of at most maxChars characters.
 */
export function wrapText(text, maxChars = 64) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [''];

  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
      continue;
    }

    if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        current = '';
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (chunk.length === maxChars && i + maxChars < word.length) {
            lines.push(chunk);
          } else {
            current = chunk;
          }
        }
      }
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines;
}

/**
 * Fetch quotes from a GitHub Gist (via API or direct gist.githubusercontent.com raw URL).
 */
export async function fetchGistQuotes({ gistId, gistUrl, filename, token }) {
  const resolvedId = extractGistId(gistId) || extractGistId(gistUrl);
  const headers = {
    'User-Agent': 'quote-of-the-day-svg-generator'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (!resolvedId) {
    const rawTarget = String(gistUrl || '').trim();
    if (!/^https:\/\/gist\.githubusercontent\.com\//i.test(rawTarget)) {
      throw new Error(
        'Invalid Gist configuration: provide a valid Gist ID, gist.github.com URL, or gist.githubusercontent.com raw URL.'
      );
    }
    const rawResp = await fetch(rawTarget, { headers });
    if (!rawResp.ok) {
      throw new Error(`Failed to fetch raw Gist URL with HTTP ${rawResp.status}`);
    }
    const rawText = await rawResp.text();
    const quotes = parseQuotesContent(rawText, filename || rawTarget);
    if (quotes.length === 0) {
      throw new Error('No quotes found in the raw Gist file.');
    }
    return quotes;
  }

  const apiResp = await fetch(`https://api.github.com/gists/${resolvedId}`, {
    headers: {
      ...headers,
      Accept: 'application/vnd.github+json'
    }
  });
  if (!apiResp.ok) {
    throw new Error(`GitHub Gist API request failed with HTTP ${apiResp.status}`);
  }

  const gistData = await apiResp.json();
  const files = gistData?.files || {};
  const fileKeys = Object.keys(files);
  if (fileKeys.length === 0) {
    throw new Error('The target Gist contains no files.');
  }

  const chosenFile = filename && files[filename] ? files[filename] : files[fileKeys[0]];
  let content = chosenFile?.content || '';
  if (chosenFile?.truncated && chosenFile?.raw_url) {
    const rawResp = await fetch(chosenFile.raw_url, { headers });
    if (rawResp.ok) {
      content = await rawResp.text();
    }
  }

  const quotes = parseQuotesContent(content, chosenFile?.filename || filename || '');
  if (quotes.length === 0) {
    throw new Error('No parseable quotes found in the selected Gist file.');
  }
  return quotes;
}

/**
 * Render an adaptive-height Reverse: 1999 Timekeeper's Archive Quote of the Day SVG (840px, static, dark or light).
 */
export function renderQuoteCardSvg({ quote, author, date, isDemo = false }, theme = 'dark') {
  const mode = theme === 'light' ? 'light' : 'dark';
  const t = quoteThemes[mode];
  const p = t.prefix;

  const cleanQuote = String(quote || '').trim();
  const cleanAuthor = String(author || '').trim();
  const cleanDate = String(date || new Date().toISOString().slice(0, 10)).trim();

  const lines = wrapText(cleanQuote, 64);
  const lineHeight = 23;
  const quoteStartY = 66;
  const quoteHeight = lines.length * lineHeight;
  const authorHeight = cleanAuthor ? 24 : 8;
  const totalHeight = Math.max(146, quoteStartY + quoteHeight + authorHeight + 36);
  const clockCenterY = Math.round(totalHeight / 2);

  const quoteLinesSvg = lines
    .map((line, idx) => {
      const ly = quoteStartY + idx * lineHeight;
      const prefix = idx === 0 ? '“' : '';
      const suffix = idx === lines.length - 1 ? '”' : '';
      return `<text x="112" y="${ly}" class="${p}-serif" font-size="15" font-style="italic" font-weight="600" fill="${t.quoteText}">${escapeXml(prefix + line + suffix)}</text>`;
    })
    .join('\n    ');

  const authorY = quoteStartY + quoteHeight + 6;
  const authorSvg = cleanAuthor
    ? `<text x="112" y="${authorY}" class="${p}-serif" font-size="12.5" font-weight="700" fill="${t.authorText}">— ${escapeXml(cleanAuthor)}</text>`
    : '';

  const footerY = totalHeight - 15;
  const footerText = isDemo
    ? 'Preview Mode • Add QUOTES_GIST_ID or QUOTES_GIST_URL to sync your Gist'
    : 'Synced daily from GitHub Gist';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="${totalHeight}" viewBox="0 0 840 ${totalHeight}" role="img" aria-label="Timekeeper&apos;s Archive Quote of the Day (${mode} mode)">
  <defs>
    <linearGradient id="${p}-bg-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${t.bgStart}" />
      <stop offset="100%" stop-color="${t.bgEnd}" />
    </linearGradient>
    <linearGradient id="${p}-accent-bar" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${t.goldStart}" />
      <stop offset="100%" stop-color="${t.goldEnd}" />
    </linearGradient>
    <clipPath id="${p}-card-clip">
      <rect x="1" y="1" width="838" height="${totalHeight - 2}" rx="16" ry="16" />
    </clipPath>
  </defs>

  <style>
    .${p}-font {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    .${p}-serif {
      font-family: Georgia, "Times New Roman", Times, serif;
    }
  </style>

  <g clip-path="url(#${p}-card-clip)">
    <!-- Unified Neutral Canvas -->
    <rect x="0" y="0" width="840" height="${totalHeight}" fill="url(#${p}-bg-grad)" />

    <!-- Antique Gold Left Accent Bar -->
    <rect x="0" y="0" width="8" height="${totalHeight}" fill="url(#${p}-accent-bar)" />

    <!-- Subtle Art-Deco Corner Brackets -->
    <g stroke="${t.goldMuted}" stroke-width="1.3" fill="none" opacity="0.75">
      <path d="M 18 22 L 18 14 L 26 14" />
      <path d="M 822 22 L 822 14 L 814 14" />
      <path d="M 18 ${totalHeight - 22} L 18 ${totalHeight - 14} L 26 ${totalHeight - 14}" />
      <path d="M 822 ${totalHeight - 22} L 822 ${totalHeight - 14} L 814 ${totalHeight - 14}" />
    </g>

    <!-- Faint Static Gold Storm Rain Margin Lines -->
    <g opacity="0.38">
      <line x1="818" y1="${Math.max(46, clockCenterY - 6)}" x2="818" y2="${Math.max(30, clockCenterY - 22)}" stroke="${t.goldStart}" stroke-width="1.2" stroke-linecap="round" />
      <circle cx="818" cy="${Math.max(27, clockCenterY - 25)}" r="1.2" fill="${t.goldEnd}" />
      <line x1="826" y1="${Math.min(totalHeight - 28, clockCenterY + 28)}" x2="826" y2="${Math.min(totalHeight - 42, clockCenterY + 14)}" stroke="${t.goldStart}" stroke-width="1.1" stroke-linecap="round" />
      <circle cx="826" cy="${Math.min(totalHeight - 45, clockCenterY + 11)}" r="1.1" fill="${t.goldEnd}" />
    </g>

    <!-- Left Mini Timekeeper Antique Clockwork Dial -->
    <g transform="translate(60, ${clockCenterY})">
      <circle cx="0" cy="0" r="28" fill="${t.clockBg}" stroke="url(#${p}-accent-bar)" stroke-width="1.8" />
      <circle cx="0" cy="0" r="23" fill="none" stroke="${t.goldMuted}" stroke-width="0.9" />
      <circle cx="0" cy="0" r="18" fill="none" stroke="${t.goldStart}" stroke-width="1.1" stroke-dasharray="2.5 3.5" />

      <text x="0" y="-17.5" text-anchor="middle" class="${p}-serif" font-size="6" font-weight="700" fill="${t.authorText}">XII</text>
      <text x="20" y="2" text-anchor="middle" class="${p}-serif" font-size="6" font-weight="700" fill="${t.authorText}">III</text>
      <text x="0" y="22.5" text-anchor="middle" class="${p}-serif" font-size="6" font-weight="700" fill="${t.authorText}">VI</text>
      <text x="-20" y="2" text-anchor="middle" class="${p}-serif" font-size="6" font-weight="700" fill="${t.authorText}">IX</text>

      <!-- Vintage Angled Hands (~11:52) -->
      <g transform="rotate(-38)">
        <line x1="0" y1="4" x2="0" y2="-15" stroke="${t.goldEnd}" stroke-width="1.6" stroke-linecap="round" />
      </g>
      <line x1="0" y1="0" x2="9" y2="-5.5" stroke="${t.goldStart}" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="0" cy="0" r="2.4" fill="${t.clockBg}" stroke="${t.goldEnd}" stroke-width="1.2" />
    </g>

    <!-- Top Row: Timekeeper Archive Header & Date -->
    <rect x="112" y="18" width="172" height="22" rx="11" fill="${t.badgeBg}" stroke="${t.badgeStroke}" stroke-width="1.2" />
    <polygon points="125,29 129,25 133,29 129,33" fill="${t.goldStart}" />
    <text x="140" y="32.5" class="${p}-serif" font-size="9.5" font-weight="700" letter-spacing="0.9" fill="${t.badgeText}">TIMEKEEPER&apos;S ARCHIVE</text>

    <text x="802" y="33" text-anchor="end" class="${p}-font" font-size="10.5" font-weight="700" fill="${t.mutedText}">${escapeXml(cleanDate)}</text>

    <!-- Quote Lines & Author -->
    ${quoteLinesSvg}
    ${authorSvg}

    <!-- Subtle Footer -->
    <line x1="112" y1="${footerY - 14}" x2="802" y2="${footerY - 14}" stroke="${t.divider}" stroke-width="1" />
    <text x="112" y="${footerY}" class="${p}-font" font-size="9.5" font-weight="600" fill="${t.mutedText}">${escapeXml(footerText)}</text>
    <text x="802" y="${footerY}" text-anchor="end" class="${p}-serif" font-size="9.5" font-weight="700" fill="${t.mutedText}">Quote of the Day</text>
  </g>

  <!-- Unified Outer Border -->
  <rect x="1" y="1" width="838" height="${totalHeight - 2}" rx="16" ry="16" fill="none" stroke="${t.border}" stroke-width="2" />
</svg>
`;
}

function getDemoQuote() {
  return {
    quote: 'Even after the forest burns to ashes, a single seed can choose to take root and grow again.',
    author: 'Druvis III',
    date: new Date().toISOString().slice(0, 10),
    isDemo: true
  };
}

function runSelfTests() {
  assert.equal(escapeXml(`a & b < c > "d" 'e'`), 'a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos;');

  assert.equal(extractGistId('a1b2c3d4e5f60718293a'), 'a1b2c3d4e5f60718293a');
  assert.equal(
    extractGistId('https://gist.github.com/fauzan/a1b2c3d4e5f60718293a/'),
    'a1b2c3d4e5f60718293a'
  );
  assert.equal(
    extractGistId('https://gist.githubusercontent.com/fauzan/a1b2c3d4e5f60718293a/raw/quotes.txt'),
    null
  );

  const fromJsonStrings = parseQuotesContent('["First quote", "Second quote — Seneca"]', 'quotes.json');
  assert.equal(fromJsonStrings.length, 2);
  assert.equal(fromJsonStrings[1].quote, 'Second quote');
  assert.equal(fromJsonStrings[1].author, 'Seneca');

  const fromJsonObjects = parseQuotesContent(
    JSON.stringify([{ quote: 'Stay curious.', author: 'Vertin' }]),
    'quotes.json'
  );
  assert.equal(fromJsonObjects.length, 1);
  assert.equal(fromJsonObjects[0].author, 'Vertin');

  const fromAuthorComma = parseQuotesContent(
    'Druvis III, Even after the forest burns to ashes, a single seed can choose to take root and grow again.\nAuthor, Life is short - brew good coffee.',
    'quotes.txt'
  );
  assert.equal(fromAuthorComma.length, 2);
  assert.equal(fromAuthorComma[0].author, 'Druvis III');
  assert.equal(
    fromAuthorComma[0].quote,
    'Even after the forest burns to ashes, a single seed can choose to take root and grow again.'
  );
  assert.equal(fromAuthorComma[1].author, 'Author');
  assert.equal(fromAuthorComma[1].quote, 'Life is short - brew good coffee.');

  const fromMarkdown = parseQuotesContent(
    '# My Quotes\n---\n- Build small things daily — Fauzan\n> Keep going - Tracen\n',
    'quotes.md'
  );
  assert.equal(fromMarkdown.length, 2);
  assert.equal(fromMarkdown[0].quote, 'Build small things daily');
  assert.equal(fromMarkdown[0].author, 'Fauzan');
  assert.equal(fromMarkdown[1].quote, 'Keep going');
  assert.equal(fromMarkdown[1].author, 'Tracen');

  const day1 = new Date('2026-12-06T12:00:00Z');
  const day2 = new Date('2026-12-07T12:00:00Z');
  const q1 = pickQuoteOfTheDay(fromJsonStrings, day1);
  const q2 = pickQuoteOfTheDay(fromJsonStrings, day2);
  assert.notEqual(q1.quote, q2.quote);

  const wrapped = wrapText('One two three four five six seven eight nine ten', 15);
  assert.ok(wrapped.length >= 3);
  assert.ok(wrapped.every((l) => l.length <= 15));

  for (const [mode, expectedBg] of [
    ['dark', '#141821'],
    ['light', '#F8FAFC']
  ]) {
    const svg = renderQuoteCardSvg(
      {
        quote: 'Test <quote> & "symbols"',
        author: 'Druvis III',
        date: '2026-12-06',
        isDemo: false
      },
      mode
    );
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes(expectedBg), `Expected ${expectedBg} in ${mode} SVG`);
    assert.ok(svg.includes('Test &lt;quote&gt; &amp; &quot;symbols&quot;'));
    assert.ok(svg.includes('TIMEKEEPER&apos;S ARCHIVE'));
    assert.ok(svg.includes('Quote of the Day'));
    assert.ok(!svg.includes('Reverse: 1999'));
    assert.ok(svg.includes('Druvis III'));
    assert.ok(!svg.includes('@keyframes'));
    assert.ok(!svg.includes('<script'));
    assert.ok(!/[\u3040-\u30ff\u4e00-\u9faf]/.test(svg));
  }

  console.log('All Reverse: 1999 dual-theme Quote of the Day self-tests passed.');
}

async function main() {
  const args = new Set(process.argv.slice(2));

  if (args.has('--test')) {
    runSelfTests();
    return;
  }

  let cardData;
  if (args.has('--demo')) {
    cardData = getDemoQuote();
  } else {
    const gistId = process.env.QUOTES_GIST_ID || '';
    const gistUrl = process.env.QUOTES_GIST_URL || '';
    const filename = process.env.QUOTES_GIST_FILENAME || '';
    const token = process.env.GITHUB_TOKEN || '';

    if (!gistId && !gistUrl) {
      console.log('QUOTES_GIST_ID and QUOTES_GIST_URL are not set; skipping Quote of the Day update.');
      return;
    }

    const quotes = await fetchGistQuotes({ gistId, gistUrl, filename, token });
    const now = new Date();
    const picked = pickQuoteOfTheDay(quotes, now);
    cardData = {
      quote: picked.quote,
      author: picked.author,
      date: now.toISOString().slice(0, 10),
      isDemo: false
    };
  }

  fs.mkdirSync(path.dirname(outputDarkPath), { recursive: true });
  fs.writeFileSync(outputDarkPath, renderQuoteCardSvg(cardData, 'dark'), 'utf8');
  fs.writeFileSync(outputLightPath, renderQuoteCardSvg(cardData, 'light'), 'utf8');
  console.log(
    `Generated ${path.relative(repoRoot, outputDarkPath)} and ${path.relative(repoRoot, outputLightPath)} (${cardData.isDemo ? 'demo' : 'live'}).`
  );
}

const isEntryPoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryPoint) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
