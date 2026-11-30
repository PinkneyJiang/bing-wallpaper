/**
 * @file Bing 壁纸杂志风 Markdown 渲染器
 * @description 读取 `data/wallpapers.json`，生成高颜值首页 `README.md` 与按年月划分的
 * `archives/YYYY/YYYY-MM.md` 分期画册，并在全站导流链接指向 `https://sitetemplates.cn/wallpapers`。
 * @dependencies node:fs, node:path
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'data', 'wallpapers.json');
const ARCHIVES_DIR = path.join(ROOT_DIR, 'archives');
const README_PATH = path.join(ROOT_DIR, 'README.md');
const GALLERY_URL = 'https://sitetemplates.cn/wallpapers';

/**
 * 转义 Markdown/HTML 单元格中的特殊字符，防止破坏表格布局。
 *
 * @param {string} raw - 原始文本
 * @returns {string} 转义后的安全文本
 */
function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\|/g, '&#124;');
}

/**
 * 根据壁纸 `urlbase` 构建指定分辨率的 Bing 官方 CDN 地址。
 *
 * @param {string} urlbase - Bing 壁纸路径前缀
 * @param {'400x240' | '800x480' | '1920x1080' | 'UHD'} size - 分辨率后缀
 * @returns {string} 完整 HTTPS 图片地址
 */
function buildImageUrl(urlbase, size) {
  return `https://cn.bing.com${urlbase}_${size}.jpg`;
}

/**
 * 将壁纸数组渲染为 3 列杂志风 HTML 卡片表格（原生兼容 GitHub 亮/暗双色主题）。
 *
 * @param {Array<object>} items - 壁纸条目数组
 * @returns {string} 渲染后的 Markdown/HTML 表格字符串
 */
function renderCardGrid(items) {
  const rows = [];
  for (let i = 0; i < items.length; i += 3) {
    const slice = items.slice(i, i + 3);
    const cells = slice.map((w) => {
      const thumb = buildImageUrl(w.urlbase, '400x240');
      const hd = buildImageUrl(w.urlbase, '1920x1080');
      const uhd = buildImageUrl(w.urlbase, 'UHD');
      const safeTitle = escapeHtml(w.title || '每日精选壁纸');
      const safeCategory = escapeHtml(w.category || '自然风景');
      return [
        `<td width="33%" align="center" valign="top">`,
        `<a href="${uhd}" title="${safeTitle}">`,
        `<img src="${thumb}" alt="${safeTitle}" width="100%" />`,
        `</a><br />`,
        `<strong>${safeTitle}</strong><br />`,
        `<sub>📅 ${escapeHtml(w.date)} · 🏷️ ${safeCategory}</sub><br />`,
        `<a href="${uhd}"><code>4K 原图</code></a> · <a href="${hd}"><code>1080P</code></a>`,
        `</td>`,
      ].join('\n');
    });
    while (cells.length < 3) {
      cells.push('<td width="33%"></td>');
    }
    rows.push(`<tr>\n${cells.join('\n')}\n</tr>`);
  }
  return `<table>\n${rows.join('\n')}\n</table>`;
}

/**
 * 渲染单个月份的独立画册文件 `archives/YYYY/YYYY-MM.md`。
 *
 * @param {string} yearMonth - 年月标识（如 `2026-11`）
 * @param {Array<object>} items - 当月壁纸列表（按日期倒序）
 * @returns {string} 完整月度画册 Markdown 内容
 */
function renderMonthArchive(yearMonth, items) {
  const [year, month] = yearMonth.split('-');
  const storyList = items
    .map((w) => {
      const uhd = buildImageUrl(w.urlbase, 'UHD');
      const hd = buildImageUrl(w.urlbase, '1920x1080');
      const link = w.copyrightLink || 'https://cn.bing.com';
      return `- **${w.date}** · **${w.title}**（${w.category}）— ${w.copyright} · [4K 原图](${uhd}) | [1080P](${hd}) | [必应故事](${link})`;
    })
    .join('\n');

  return [
    `<div align="center">`,
    ``,
    `# 📅 ${year} 年 ${month} 月必应高清壁纸画册`,
    ``,
    `> 当月共收录 **${items.length}** 期必应中国区高清摄影壁纸 · [⬅️ 返回首页](../../README.md) · [✨ 前往识途在线壁纸画廊](${GALLERY_URL})`,
    ``,
    `</div>`,
    ``,
    `---`,
    ``,
    `## 🖼️ 当月精选墙`,
    ``,
    renderCardGrid(items),
    ``,
    `---`,
    ``,
    `## 📖 每日图文详情与版权归属`,
    ``,
    storyList,
    ``,
    `---`,
    ``,
    `<div align="center">`,
    `<sub>更多壁纸搜索、主题筛选与收藏体验，请访问 <a href="${GALLERY_URL}">识途 · 每日精彩壁纸 (sitetemplates.cn/wallpapers)</a></sub>`,
    `</div>`,
    ``,
  ].join('\n');
}

/**
 * 主渲染入口：读取 `data/wallpapers.json`，生成首页 `README.md` 与全部分月归档。
 *
 * @returns {{ total: number, monthCount: number }} 渲染统计摘要
 */
export function renderAllMarkdown() {
  const wallpapers = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  wallpapers.sort((a, b) => b.date.localeCompare(a.date));

  const latest = wallpapers[0];
  const recent30 = wallpapers.slice(0, 30);

  // 按 YYYY-MM 分组生成月度归档
  const byMonth = new Map();
  for (const w of wallpapers) {
    const ym = (w.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    if (!byMonth.has(ym)) byMonth.set(ym, []);
    byMonth.get(ym).push(w);
  }

  fs.mkdirSync(ARCHIVES_DIR, { recursive: true });
  const yearsMap = new Map();

  for (const [ym, list] of byMonth.entries()) {
    const [year] = ym.split('-');
    const yearDir = path.join(ARCHIVES_DIR, year);
    fs.mkdirSync(yearDir, { recursive: true });
    fs.writeFileSync(path.join(yearDir, `${ym}.md`), renderMonthArchive(ym, list), 'utf8');

    if (!yearsMap.has(year)) yearsMap.set(year, []);
    yearsMap.get(year).push({ ym, count: list.length });
  }

  const sortedYears = Array.from(yearsMap.keys()).sort((a, b) => b.localeCompare(a));
  const archiveSections = sortedYears
    .map((year, idx) => {
      const months = yearsMap
        .get(year)
        .sort((a, b) => b.ym.localeCompare(a.ym))
        .map(({ ym, count }) => `[📅 ${ym}（${count} 期）](archives/${year}/${ym}.md)`)
        .join(' · ');
      const openAttr = idx === 0 ? ' open' : '';
      return [
        `<details${openAttr}>`,
        `<summary><strong>📂 ${year} 年归档</strong></summary>`,
        ``,
        months,
        ``,
        `</details>`,
      ].join('\n');
    })
    .join('\n\n');

  const latestHd = latest ? buildImageUrl(latest.urlbase, '1920x1080') : '';
  const latestUhd = latest ? buildImageUrl(latest.urlbase, 'UHD') : '';
  const latestStory = latest?.copyrightLink || 'https://cn.bing.com';

  const readmeContent = [
    `<div align="center">`,
    ``,
    `# 🌄 必应每日高清壁纸画册 · Bing Wallpaper Daily`,
    ``,
    `<p>`,
    `  <strong>每天自动同步必应中国区（<code>zh-CN</code>）官方高清摄影壁纸，保留完整中文标题与摄影师故事。</strong><br />`,
    `  <sub>纯正官方直链 · 零图片托管 · 按年月自动归档 · 提供标准化 JSON 数据源</sub>`,
    `</p>`,
    ``,
    `<p>`,
    `  <a href="${GALLERY_URL}"><img src="https://img.shields.io/badge/✨_在线画廊-sitetemplates.cn%2Fwallpapers-0ea5e9?style=for-the-badge" alt="在线壁纸画廊" /></a>`,
    `  <img src="https://img.shields.io/badge/已归档-${wallpapers.length}_期-10b981?style=for-the-badge" alt="归档期数" />`,
    `  <img src="https://img.shields.io/badge/画质-4K_UHD_%2F_1080P-6366f1?style=for-the-badge" alt="4K 原图" />`,
    `  <img src="https://img.shields.io/badge/更新频率-每日自动-f59e0b?style=for-the-badge" alt="每日更新" />`,
    `  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-zinc?style=for-the-badge" alt="MIT License" /></a>`,
    `</p>`,
    ``,
    `> 🌐 **想要更爽的看图体验？** 访问 **[识途 · 每日精彩壁纸 (${GALLERY_URL})](${GALLERY_URL})** —— 支持关键词检索、6 大主题筛选（自然风景 / 海洋湖泊 / 星空极光 / 城市建筑 / 动物生灵 / 人文光影）、暗黑模式、本地收藏与 4K 一键预览。`,
    ``,
    `</div>`,
    ``,
    `---`,
    ``,
    `## ✨ 今日精选封面 · ${latest?.date ?? ''}`,
    ``,
    latest
      ? [
          `<div align="center">`,
          `<a href="${latestUhd}">`,
          `  <img src="${latestHd}" alt="${escapeHtml(latest.title)}" width="880" />`,
          `</a>`,
          `</div>`,
          ``,
          `> **${latest.title}**（🏷️ ${latest.category}）  `,
          `> ${latest.copyright}`,
          ``,
          `<div align="center">`,
          `<a href="${latestUhd}"><strong>📥 下载 4K 超清原图 (UHD)</strong></a> &nbsp;·&nbsp; `,
          `<a href="${latestHd}"><strong>🖼️ 1080P 高清大图</strong></a> &nbsp;·&nbsp; `,
          `<a href="${latestStory}"><strong>🌐 必应故事详情</strong></a> &nbsp;·&nbsp; `,
          `<a href="${GALLERY_URL}"><strong>✨ 在线画廊预览</strong></a>`,
          `</div>`,
        ].join('\n')
      : '',
    ``,
    `---`,
    ``,
    `## 🖼️ 近 30 期精选画廊`,
    ``,
    renderCardGrid(recent30),
    ``,
    `---`,
    ``,
    `## 📚 历史分月归档画册`,
    ``,
    archiveSections,
    ``,
    `---`,
    ``,
    `## 🛠️ 开放数据与生态联动`,
    ``,
    `- **交互式在线壁纸站**：👉 **[https://sitetemplates.cn/wallpapers](${GALLERY_URL})**（实时同步本库数据，提供更优雅的瀑布流浏览与搜索筛选）`,
    `- **标准化 JSON 元数据**：[\`data/wallpapers.json\`](data/wallpapers.json)（按日期倒序，字段含 \`date\`、\`title\`、\`copyright\`、\`copyrightLink\`、\`urlbase\`、\`category\`、\`featured\`）`,
    `- **全自动更新机制**：每日通过 GitHub Actions（[\`.github/workflows/sync-daily.yml\`](.github/workflows/sync-daily.yml)）自动拉取 Bing \`mkt=zh-CN\` 官方接口，按核心素材 ID 与日期双维度去重后自动生成月度画册与首页展示。`,
    `- **版权声明**：本仓库不存储或托管任何第三方图片文件，所有壁纸预览与下载链接均直连微软必应官方 CDN（\`cn.bing.com\`），图片版权归原摄影师及必应所有，仅限个人桌面学习与欣赏使用。`,
    ``,
  ].join('\n');

  fs.writeFileSync(README_PATH, readmeContent, 'utf8');
  return { total: wallpapers.length, monthCount: byMonth.size };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('render-markdown.mjs')) {
  const stats = renderAllMarkdown();
  console.log(`[Render] 已生成首页 README.md 与 ${stats.monthCount} 个月度归档（共 ${stats.total} 期壁纸）。`);
}
