#!/usr/bin/env node

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, '..');
const outputDarkPath = path.join(repoRoot, 'assets', 'uma-trainer-stats.svg');
const outputLightPath = path.join(repoRoot, 'assets', 'uma-trainer-stats-light.svg');

const gradePalettes = {
  dark: [
    { grade: 'G', color: '#94A3B8' },
    { grade: 'F', color: '#7DD3FC' },
    { grade: 'E', color: '#38BDF8' },
    { grade: 'D', color: '#0EA5E9' },
    { grade: 'C', color: '#34D399' },
    { grade: 'B', color: '#F472B6' },
    { grade: 'A', color: '#E5C76B' },
    { grade: 'S', color: '#D4AF37' },
    { grade: 'SS', color: '#F472B6' }
  ],
  light: [
    { grade: 'G', color: '#64748B' },
    { grade: 'F', color: '#0EA5E9' },
    { grade: 'E', color: '#0284C7' },
    { grade: 'D', color: '#0369A1' },
    { grade: 'C', color: '#059669' },
    { grade: 'B', color: '#DB2777' },
    { grade: 'A', color: '#B4861C' },
    { grade: 'S', color: '#9A6F10' },
    { grade: 'SS', color: '#BE185D' }
  ]
};

const statThresholds = {
  speed: [10, 30, 75, 150, 300, 600, 1000, 2000],
  stamina: [5, 15, 35, 65, 110, 170, 230, 300],
  power: [1, 5, 15, 30, 60, 120, 220, 400],
  guts: [1, 5, 15, 30, 60, 120, 220, 400],
  wit: [1, 3, 6, 10, 16, 25, 40, 65]
};

const themeTokens = {
  dark: {
    prefix: 'um',
    bgStart: '#141821',
    bgEnd: '#171C27',
    tileBg: '#1C2230',
    recessBg: '#0F131B',
    border: '#2A3244',
    divider: '#242B3B',
    textPrimary: '#EDF2F7',
    textMuted: '#94A3B8',
    headerStart: '#182924',
    headerEnd: '#1F4035',
    headerRule: '#34D399',
    headerTitle: '#EDF2F7',
    headerUser: '#34D399',
    liveBg: '#0F131B',
    liveBgOpacity: '0.72',
    liveText: '#EDF2F7',
    horseshoeBg: '#141821',
    horseshoeStroke: '#D4AF37',
    horseshoeArc: '#E5C76B',
    horseshoeDot: '#D4AF37',
    moodStroke: '#EDF2F7',
    moodText: '#141821',
    sectionAccent: '#34D399',
    statusNoteColor: '#34D399',
    statColors: {
      speed: '#38BDF8',
      stamina: '#F472B6',
      power: '#D4AF37',
      guts: '#7DD3FC',
      wit: '#34D399'
    },
    aptitudeColors: {
      S: '#D4AF37',
      A: '#F472B6',
      B: '#38BDF8',
      C: '#34D399'
    },
    moodColors: {
      GREAT: ['#F472B6', '#DB2777'],
      GOOD: ['#34D399', '#10B981'],
      NORMAL: ['#D4AF37', '#B89328'],
      COFFEE: ['#38BDF8', '#0EA5E9']
    }
  },
  light: {
    prefix: 'uml',
    bgStart: '#F8FAFC',
    bgEnd: '#F1F5F9',
    tileBg: '#FFFFFF',
    recessBg: '#E2E8F0',
    border: '#CBD5E1',
    divider: '#E2E8F0',
    textPrimary: '#0F172A',
    textMuted: '#64748B',
    headerStart: '#ECFDF5',
    headerEnd: '#D1FAE5',
    headerRule: '#059669',
    headerTitle: '#0F172A',
    headerUser: '#059669',
    liveBg: '#FFFFFF',
    liveBgOpacity: '0.92',
    liveText: '#0F172A',
    horseshoeBg: '#FFFFFF',
    horseshoeStroke: '#B4861C',
    horseshoeArc: '#9A6F10',
    horseshoeDot: '#B4861C',
    moodStroke: '#FFFFFF',
    moodText: '#FFFFFF',
    sectionAccent: '#059669',
    statusNoteColor: '#059669',
    statColors: {
      speed: '#0284C7',
      stamina: '#DB2777',
      power: '#B4861C',
      guts: '#0369A1',
      wit: '#059669'
    },
    aptitudeColors: {
      S: '#9A6F10',
      A: '#DB2777',
      B: '#0284C7',
      C: '#059669'
    },
    moodColors: {
      GREAT: ['#DB2777', '#BE185D'],
      GOOD: ['#059669', '#047857'],
      NORMAL: ['#B4861C', '#9A6F10'],
      COFFEE: ['#0284C7', '#0369A1']
    }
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
 * Map a numeric stat value to an Uma Musume rank grade, color, and fill ratio.
 */
export function getRank(value, thresholds, theme = 'dark') {
  const safeVal = Math.max(0, Number(value) || 0);
  let tierIndex = 0;
  for (let i = 0; i < thresholds.length; i += 1) {
    if (safeVal >= thresholds[i]) {
      tierIndex = i + 1;
    }
  }
  const palette = gradePalettes[theme] || gradePalettes.dark;
  const paletteEntry = palette[tierIndex];
  const maxThreshold = thresholds[thresholds.length - 1] || 1;
  const fillRatio = Math.min(1, Math.max(0.1, safeVal / maxThreshold));
  return {
    grade: paletteEntry.grade,
    color: paletteEntry.color,
    fillRatio
  };
}

/**
 * Map recent 14-day commit activity to a pure-English Uma Musume mood badge and condition note.
 */
export function getMood(recent14dCommits, theme = 'dark') {
  const commits = Math.max(0, Number(recent14dCommits) || 0);
  const tokens = themeTokens[theme] || themeTokens.dark;
  if (commits >= 15) {
    return {
      label: 'GREAT',
      icon: '▲▲',
      bgStart: tokens.moodColors.GREAT[0],
      bgEnd: tokens.moodColors.GREAT[1],
      statusNote: 'Peak form — consistent commits over the last 14 days.'
    };
  }
  if (commits >= 5) {
    return {
      label: 'GOOD',
      icon: '▲',
      bgStart: tokens.moodColors.GOOD[0],
      bgEnd: tokens.moodColors.GOOD[1],
      statusNote: 'Steady pace — keeping momentum across recent projects.'
    };
  }
  if (commits >= 1) {
    return {
      label: 'NORMAL',
      icon: '▶',
      bgStart: tokens.moodColors.NORMAL[0],
      bgEnd: tokens.moodColors.NORMAL[1],
      statusNote: 'Cruising speed — tinkering on side projects and configs.'
    };
  }
  return {
    label: 'COFFEE',
    icon: '☕',
    bgStart: tokens.moodColors.COFFEE[0],
    bgEnd: tokens.moodColors.COFFEE[1],
    statusNote: 'Rest & recharge — brewing coffee between commits.'
  };
}

/**
 * Compute active days, current streak, and 14-day commit count from GitHub GraphQL calendar weeks.
 */
export function computeCalendarMetrics(weeks) {
  const days = (weeks || [])
    .flatMap((week) => week?.contributionDays || [])
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  let activeDays = 0;
  for (const day of days) {
    if ((day.contributionCount || 0) > 0) {
      activeDays += 1;
    }
  }

  const recentSlice = days.slice(-14);
  const recent14dCommits = recentSlice.reduce((sum, day) => sum + (day.contributionCount || 0), 0);

  let currentStreak = 0;
  if (days.length > 0) {
    let idx = days.length - 1;
    if ((days[idx].contributionCount || 0) === 0) {
      idx -= 1;
    }
    while (idx >= 0 && (days[idx].contributionCount || 0) > 0) {
      currentStreak += 1;
      idx -= 1;
    }
  }

  return { activeDays, currentStreak, recent14dCommits };
}

function getAptitudeGrade(percent, theme = 'dark') {
  const colors = (themeTokens[theme] || themeTokens.dark).aptitudeColors;
  if (percent >= 30) return { grade: 'S', color: colors.S };
  if (percent >= 15) return { grade: 'A', color: colors.A };
  if (percent >= 7) return { grade: 'B', color: colors.B };
  return { grade: 'C', color: colors.C };
}

function formatCompactNumber(num) {
  const n = Math.max(0, Number(num) || 0);
  if (n >= 10000) {
    return `${(n / 1000).toFixed(1)}k`;
  }
  return n.toLocaleString('en-US');
}

/**
 * Merge owned and contributed repo language byte totals, deduplicating by nameWithOwner.
 */
export function aggregateLanguages(repoGroups) {
  const seenRepos = new Set();
  const langMap = new Map();

  for (const group of repoGroups || []) {
    for (const repo of group || []) {
      const repoKey = repo?.nameWithOwner;
      if (repoKey) {
        if (seenRepos.has(repoKey)) continue;
        seenRepos.add(repoKey);
      }
      const edges = repo?.languages?.edges || [];
      for (const edge of edges) {
        const langName = edge?.node?.name;
        const size = edge?.size || 0;
        if (!langName || size <= 0) continue;
        const existing = langMap.get(langName);
        if (existing) {
          existing.size += size;
        } else {
          langMap.set(langName, {
            name: langName,
            color: edge?.node?.color || '#94A3B8',
            size
          });
        }
      }
    }
  }

  const sortedLangs = Array.from(langMap.values())
    .sort((a, b) => b.size - a.size)
    .slice(0, 5);
  const topLangBytes = sortedLangs.reduce((sum, item) => sum + item.size, 0) || 1;
  return sortedLangs.map((item) => ({
    name: item.name,
    color: item.color,
    percent: Number(((item.size / topLangBytes) * 100).toFixed(1))
  }));
}

/**
 * Fetch GitHub profile statistics and language breakdown using the GraphQL API.
 */
export async function fetchGitHubStats(username, token) {
  const query = `
    query TrainerStats($login: String!) {
      user(login: $login) {
        login
        contributionsCollection {
          totalCommitContributions
          restrictedContributionsCount
          totalIssueContributions
          totalPullRequestContributions
          totalPullRequestReviewContributions
          contributionCalendar {
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
        repositoriesContributedTo(first: 100, contributionTypes: [COMMIT, PULL_REQUEST, PULL_REQUEST_REVIEW, ISSUE]) {
          totalCount
          nodes {
            nameWithOwner
            languages(first: 6, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: UPDATED_AT, direction: DESC }) {
          totalCount
          nodes {
            nameWithOwner
            languages(first: 6, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
      }
    }
  `;

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'uma-trainer-stats-generator'
    },
    body: JSON.stringify({ query, variables: { login: username } })
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL request failed with HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const firstMsg = payload.errors[0]?.message || 'Unknown GraphQL error';
    throw new Error(`GitHub GraphQL error: ${firstMsg}`);
  }

  const user = payload?.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" was not found`);
  }

  const contrib = user.contributionsCollection || {};
  const totalCommits = (contrib.totalCommitContributions || 0) + (contrib.restrictedContributionsCount || 0);
  const pullRequests = contrib.totalPullRequestContributions || 0;
  const reviewsAndIssues =
    (contrib.totalPullRequestReviewContributions || 0) + (contrib.totalIssueContributions || 0);

  const calendarMetrics = computeCalendarMetrics(contrib.contributionCalendar?.weeks || []);
  const ownedRepoNodes = user.repositories?.nodes || [];
  const contributedRepoNodes = user.repositoriesContributedTo?.nodes || [];
  const languages = aggregateLanguages([ownedRepoNodes, contributedRepoNodes]);

  const nowDate = new Date().toISOString().slice(0, 10);

  return {
    username: user.login || username,
    totalCommits,
    activeDays: calendarMetrics.activeDays,
    currentStreak: calendarMetrics.currentStreak,
    recent14dCommits: calendarMetrics.recent14dCommits,
    pullRequests,
    reviewsAndIssues,
    contributedRepos: user.repositoriesContributedTo?.totalCount || ownedRepoNodes.length,
    languages,
    updatedAt: nowDate,
    isDemo: false
  };
}

/**
 * Render the static 100% Uma Musume Trainer Stats Card SVG (840 x 336, pure English, dark or light).
 */
export function renderUmaTrainerSvg(stats, theme = 'dark') {
  const mode = theme === 'light' ? 'light' : 'dark';
  const t = themeTokens[mode];
  const p = t.prefix;
  const rawUsername = String(stats.username || 'ilhamgantang');
  const safeUsername = escapeXml(rawUsername);
  const livePillX = Math.min(620, Math.round(58 + (rawUsername.length + 1) * 7.2 + 12));
  const mood = getMood(stats.recent14dCommits, mode);
  const statusLabel = stats.isDemo ? 'DEMO' : 'LIVE';

  const statItems = [
    {
      label: 'SPEED',
      sublabel: 'Commits / yr',
      value: stats.totalCommits,
      color: t.statColors.speed,
      rank: getRank(stats.totalCommits, statThresholds.speed, mode)
    },
    {
      label: 'STAMINA',
      sublabel: `${stats.currentStreak}d streak`,
      value: stats.activeDays,
      color: t.statColors.stamina,
      rank: getRank(stats.activeDays, statThresholds.stamina, mode)
    },
    {
      label: 'POWER',
      sublabel: 'Pull Requests',
      value: stats.pullRequests,
      color: t.statColors.power,
      rank: getRank(stats.pullRequests, statThresholds.power, mode)
    },
    {
      label: 'GUTS',
      sublabel: 'Reviews & Issues',
      value: stats.reviewsAndIssues,
      color: t.statColors.guts,
      rank: getRank(stats.reviewsAndIssues, statThresholds.guts, mode)
    },
    {
      label: 'WIT',
      sublabel: 'Contributed',
      value: stats.contributedRepos,
      color: t.statColors.wit,
      rank: getRank(stats.contributedRepos, statThresholds.wit, mode)
    }
  ];

  const cardWidth = 148;
  const cardGap = 12;
  const startX = 26;

  const statCardsSvg = statItems
    .map((item, idx) => {
      const x = startX + idx * (cardWidth + cardGap);
      const barMaxWidth = 122;
      const barWidth = Math.max(12, Math.round(barMaxWidth * item.rank.fillRatio));

      return `
    <g transform="translate(${x}, 66)">
      <rect x="0" y="0" width="${cardWidth}" height="124" rx="12" fill="${t.tileBg}" stroke="${t.border}" stroke-width="1.5" />
      <rect x="0" y="0" width="${cardWidth}" height="5" rx="2.5" fill="${item.color}" />
      <circle cx="15" cy="19" r="4" fill="${item.color}" />
      <text x="25" y="22.5" class="${p}-font" font-size="10.5" font-weight="800" letter-spacing="0.7" fill="${t.textPrimary}">${escapeXml(item.label)}</text>

      <!-- Rank Badge -->
      <rect x="13" y="38" width="38" height="34" rx="8" fill="${item.rank.color}" fill-opacity="0.16" stroke="${item.rank.color}" stroke-width="1.5" />
      <text x="32" y="62" text-anchor="middle" class="${p}-font" font-size="19" font-weight="900" fill="${item.rank.color}">${escapeXml(item.rank.grade)}</text>

      <!-- Numeric Stat Value -->
      <text x="${cardWidth - 13}" y="59" text-anchor="end" class="${p}-font" font-size="20" font-weight="800" fill="${t.textPrimary}">${escapeXml(formatCompactNumber(item.value))}</text>
      <text x="${cardWidth - 13}" y="76" text-anchor="end" class="${p}-font" font-size="10.5" font-weight="600" fill="${t.textMuted}">${escapeXml(item.sublabel)}</text>

      <!-- Progress Track -->
      <rect x="13" y="96" width="${barMaxWidth}" height="10" rx="5" fill="${t.recessBg}" />
      <rect x="13" y="96" width="${barWidth}" height="10" rx="5" fill="${item.color}" />
    </g>`;
    })
    .join('\n');

  const langs =
    Array.isArray(stats.languages) && stats.languages.length > 0
      ? stats.languages.slice(0, 5)
      : [{ name: 'Code', color: t.sectionAccent, percent: 100 }];

  const totalBarWidth = 788;
  let runningX = 0;
  const stackedBarSegments = langs
    .map((lang, idx) => {
      const segWidth =
        idx === langs.length - 1
          ? Math.max(0, totalBarWidth - runningX)
          : Math.max(4, Math.round((lang.percent / 100) * totalBarWidth));
      const rect = `<rect x="${runningX}" y="0" width="${segWidth}" height="10" fill="${escapeXml(lang.color)}" />`;
      runningX += segWidth;
      return rect;
    })
    .join('\n        ');

  const pillWidth = 150;
  const pillGap = 9.5;
  const langPillsSvg = langs
    .map((lang, idx) => {
      const px = 26 + idx * (pillWidth + pillGap);
      const aptitude = getAptitudeGrade(lang.percent, mode);
      return `
    <g transform="translate(${px}, 242)">
      <rect x="0" y="0" width="${pillWidth}" height="38" rx="9" fill="${t.tileBg}" stroke="${t.border}" stroke-width="1.3" />
      <circle cx="14" cy="19" r="5" fill="${escapeXml(lang.color)}" />
      <text x="25" y="17" class="${p}-font" font-size="11.2" font-weight="700" fill="${t.textPrimary}">${escapeXml(lang.name.slice(0, 12))}</text>
      <text x="25" y="30.5" class="${p}-font" font-size="10.2" font-weight="600" fill="${t.textMuted}">${escapeXml(String(lang.percent))}%</text>
      <rect x="${pillWidth - 30}" y="8" width="22" height="22" rx="6" fill="${aptitude.color}" fill-opacity="0.16" stroke="${aptitude.color}" stroke-width="1.2" />
      <text x="${pillWidth - 19}" y="23" text-anchor="middle" class="${p}-font" font-size="12" font-weight="900" fill="${aptitude.color}">${aptitude.grade}</text>
    </g>`;
    })
    .join('\n');

  const footerRight = stats.isDemo
    ? 'Preview Mode • Run GitHub Action for live stats'
    : `Updated ${escapeXml(stats.updatedAt)} UTC`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="336" viewBox="0 0 840 336" role="img" aria-label="Uma Musume Tracen Academy Trainer Stats for ${safeUsername} (${mode} mode)">
  <defs>
    <linearGradient id="${p}-bg-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${t.bgStart}" />
      <stop offset="100%" stop-color="${t.bgEnd}" />
    </linearGradient>
    <linearGradient id="${p}-header-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${t.headerStart}" />
      <stop offset="100%" stop-color="${t.headerEnd}" />
    </linearGradient>
    <linearGradient id="${p}-mood-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${mood.bgStart}" />
      <stop offset="100%" stop-color="${mood.bgEnd}" />
    </linearGradient>
    <clipPath id="${p}-card-clip">
      <rect x="1" y="1" width="838" height="334" rx="16" ry="16" />
    </clipPath>
    <clipPath id="${p}-langbar-clip">
      <rect x="0" y="0" width="${totalBarWidth}" height="10" rx="5" />
    </clipPath>
  </defs>

  <style>
    .${p}-font {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
  </style>

  <g clip-path="url(#${p}-card-clip)">
    <!-- Unified Neutral Canvas -->
    <rect x="0" y="0" width="840" height="336" fill="url(#${p}-bg-grad)" />

    <!-- Top Tracen Header Bar -->
    <rect x="0" y="0" width="840" height="52" fill="url(#${p}-header-grad)" />
    <line x1="0" y1="52" x2="840" y2="52" stroke="${t.headerRule}" stroke-width="2" />

    <!-- Golden Horseshoe Emblem -->
    <g transform="translate(34, 26)">
      <circle cx="0" cy="0" r="14" fill="${t.horseshoeBg}" stroke="${t.horseshoeStroke}" stroke-width="1.8" />
      <path d="M -6.5 4.5 C -8.5 -3.5 -4.5 -9 0 -9 C 4.5 -9 8.5 -3.5 6.5 4.5" fill="none" stroke="${t.horseshoeArc}" stroke-width="2.4" stroke-linecap="round" />
      <circle cx="0" cy="-2" r="2" fill="${t.horseshoeDot}" />
    </g>

    <text x="58" y="24" class="${p}-font" font-size="13" font-weight="800" letter-spacing="0.8" fill="${t.headerTitle}">TRACEN ACADEMY // TRAINER STATS</text>
    <text x="58" y="40" class="${p}-font" font-size="11" font-weight="700" fill="${t.headerUser}">@${safeUsername}</text>

    <!-- Live / Demo Pill -->
    <g transform="translate(${livePillX}, 28)">
      <rect x="0" y="0" width="54" height="16" rx="8" fill="${t.liveBg}" fill-opacity="${t.liveBgOpacity}" />
      <circle cx="10" cy="8" r="3" fill="${t.sectionAccent}" />
      <text x="18" y="11" class="${p}-font" font-size="8.5" font-weight="800" fill="${t.liveText}">${statusLabel}</text>
    </g>

    <!-- Static Mood Pill -->
    <g transform="translate(700, 11)">
      <rect x="0" y="0" width="120" height="30" rx="15" fill="url(#${p}-mood-grad)" stroke="${t.moodStroke}" stroke-width="1.6" />
      <text x="60" y="19" text-anchor="middle" class="${p}-font" font-size="11.5" font-weight="800" letter-spacing="0.6" fill="${t.moodText}">${escapeXml(mood.icon)} ${escapeXml(mood.label)}</text>
    </g>

    <!-- 5 Vertical Uma Stat Cards -->
${statCardsSvg}

    <!-- Stack Aptitude / Top Languages -->
    <text x="26" y="212" class="${p}-font" font-size="10.5" font-weight="800" letter-spacing="0.8" fill="${t.sectionAccent}">STACK APTITUDE // TOP LANGUAGES</text>
    <text x="814" y="212" text-anchor="end" class="${p}-font" font-size="10" font-weight="600" fill="${t.textMuted}">Share by repository bytes</text>

    <g transform="translate(26, 222)" clip-path="url(#${p}-langbar-clip)">
      ${stackedBarSegments}
    </g>

${langPillsSvg}

    <!-- Footer with Condition Status Note -->
    <line x1="26" y1="298" x2="814" y2="298" stroke="${t.divider}" stroke-width="1" />
    <text x="26" y="318" class="${p}-font" font-size="10.5" font-style="italic" font-weight="600" fill="${t.statusNoteColor}">${escapeXml(mood.statusNote)}</text>
    <text x="814" y="318" text-anchor="end" class="${p}-font" font-size="9.5" font-weight="600" fill="${t.textMuted}">${footerRight}</text>
  </g>

  <!-- Unified Outer Border -->
  <rect x="1" y="1" width="838" height="334" rx="16" ry="16" fill="none" stroke="${t.border}" stroke-width="2" />
</svg>
`;
}

function getDemoStats() {
  return {
    username: 'ilhamgantang',
    totalCommits: 482,
    activeDays: 146,
    currentStreak: 12,
    recent14dCommits: 18,
    pullRequests: 64,
    reviewsAndIssues: 92,
    contributedRepos: 14,
    languages: [
      { name: 'Go', color: '#00ADD8', percent: 42 },
      { name: 'TypeScript', color: '#3178C6', percent: 28 },
      { name: 'JavaScript', color: '#F1E05A', percent: 14 },
      { name: 'Shell', color: '#89E051', percent: 10 },
      { name: 'Dockerfile', color: '#384D54', percent: 6 }
    ],
    updatedAt: new Date().toISOString().slice(0, 10),
    isDemo: true
  };
}

function runSelfTests() {
  assert.equal(escapeXml(`a & b < c > "d" 'e'`), 'a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos;');

  assert.equal(getRank(0, statThresholds.speed).grade, 'G');
  assert.equal(getRank(10, statThresholds.speed).grade, 'F');
  assert.equal(getRank(300, statThresholds.speed).grade, 'B');
  assert.equal(getRank(2500, statThresholds.speed).grade, 'SS');

  assert.equal(getMood(20).label, 'GREAT');
  assert.equal(getMood(8).label, 'GOOD');
  assert.equal(getMood(2).label, 'NORMAL');
  assert.equal(getMood(0).label, 'COFFEE');

  const sampleWeeks = [
    {
      contributionDays: [
        { date: '2026-12-03', contributionCount: 0 },
        { date: '2026-12-04', contributionCount: 3 },
        { date: '2026-12-05', contributionCount: 4 },
        { date: '2026-12-06', contributionCount: 0 }
      ]
    }
  ];
  const metrics = computeCalendarMetrics(sampleWeeks);
  assert.equal(metrics.activeDays, 2);
  assert.equal(metrics.currentStreak, 2);
  assert.equal(metrics.recent14dCommits, 7);

  const dedupedLangs = aggregateLanguages([
    [
      {
        nameWithOwner: 'org/ci-runner',
        languages: { edges: [{ size: 750, node: { name: 'Go', color: '#00ADD8' } }] }
      }
    ],
    [
      {
        nameWithOwner: 'org/ci-runner',
        languages: { edges: [{ size: 750, node: { name: 'Go', color: '#00ADD8' } }] }
      },
      {
        nameWithOwner: 'org/web-ui',
        languages: { edges: [{ size: 250, node: { name: 'TypeScript', color: '#3178C6' } }] }
      }
    ]
  ]);
  assert.equal(dedupedLangs.length, 2);
  assert.equal(dedupedLangs[0].name, 'Go');
  assert.equal(dedupedLangs[0].percent, 75);
  assert.equal(dedupedLangs[1].name, 'TypeScript');
  assert.equal(dedupedLangs[1].percent, 25);

  const testPayload = {
    ...getDemoStats(),
    username: 'Fauzan<Test>&"1"'
  };

  for (const [mode, expectedBg] of [
    ['dark', '#141821'],
    ['light', '#F8FAFC']
  ]) {
    const svg = renderUmaTrainerSvg(testPayload, mode);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes(expectedBg), `Expected ${expectedBg} in ${mode} SVG`);
    assert.ok(svg.includes('@Fauzan&lt;Test&gt;&amp;&quot;1&quot;'));
    assert.ok(svg.includes('TRACEN ACADEMY // TRAINER STATS'));
    assert.ok(svg.includes('Pull Requests'));
    assert.ok(svg.includes('Reviews &amp; Issues'));
    assert.ok(svg.includes('Contributed'));
    assert.ok(!svg.includes('SCHALE'));
    assert.ok(!svg.includes('@keyframes'));
    assert.ok(!svg.includes('<script'));
    assert.ok(!/[\u3040-\u30ff\u4e00-\u9faf]/.test(svg), 'SVG must contain pure English (no CJK characters)');
    assert.ok(svg.includes('<g transform="translate(700, 11)">'));
  }

  console.log('All Uma dual-theme stats generator self-tests passed.');
}

async function main() {
  const args = new Set(process.argv.slice(2));

  if (args.has('--test')) {
    runSelfTests();
    return;
  }

  let stats;
  if (args.has('--demo')) {
    stats = getDemoStats();
  } else {
    const username = process.env.GITHUB_USERNAME || process.env.GITHUB_REPOSITORY_OWNER;
    const token = process.env.GITHUB_TOKEN;
    if (!username) {
      console.error('Missing GITHUB_USERNAME or GITHUB_REPOSITORY_OWNER environment variable.');
      process.exitCode = 1;
      return;
    }
    if (!token) {
      console.error('Missing GITHUB_TOKEN environment variable.');
      process.exitCode = 1;
      return;
    }
    stats = await fetchGitHubStats(username, token);
  }

  fs.mkdirSync(path.dirname(outputDarkPath), { recursive: true });
  fs.writeFileSync(outputDarkPath, renderUmaTrainerSvg(stats, 'dark'), 'utf8');
  fs.writeFileSync(outputLightPath, renderUmaTrainerSvg(stats, 'light'), 'utf8');
  console.log(
    `Generated ${path.relative(repoRoot, outputDarkPath)} and ${path.relative(repoRoot, outputLightPath)} (${stats.isDemo ? 'demo' : 'live'}).`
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
