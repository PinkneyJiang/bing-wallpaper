/**
 * @file 必应中国区 (`zh-CN`) 每日壁纸同步脚本
 * @description 从 Bing 官方接口拉取最近 15~16 天的中文高清壁纸元数据，
 * 按核心素材名 (`assetKey`) 与日期 (`date`) 双维度去重合并入 `data/wallpapers.json`，
 * 并自动调用 `renderAllMarkdown()` 重渲染首页与全部月度画册。
 * @dependencies node:fs, node:path, ./render-markdown.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { renderAllMarkdown } from './render-markdown.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'data', 'wallpapers.json');

/**
 * 从壁纸 `urlbase` 提取核心素材名称（忽略 `_ZH-CN1234` 等区域数字后缀）。
 *
 * @param {string} urlbase - Bing 壁纸路径前缀
 * @returns {string} 归一化后的核心素材标识
 */
function extractAssetKey(urlbase) {
  const match = String(urlbase || '').match(/OHR\.([A-Za-z0-9]+)/i);
  return match ? match[1].toLowerCase() : String(urlbase || '');
}

/**
 * 结合中英文标题与版权描述推断壁纸 6 大主题分类。
 *
 * @param {string} text - 合并后的标题与描述文本
 * @returns {'自然风景' | '海洋湖泊' | '星空极光' | '城市建筑' | '动物生灵' | '人文光影'} 主题标签
 */
function inferCategory(text) {
  if (/鸟|猫|狗|鹿|鲸|熊|狐|狼|虎|象|企鹅|松鼠|昆虫|蝴蝶|动物|野生|鹰|鸭|鹅|豹|狮|猴|龟|蛙|鱼|海豚|海狮|\b(bird|owl|fox|deer|wolf|bear|whale|penguin|seal|butterfly|lion|tiger|eagle|duck|swan|wildlife|animal)\b/i.test(text)) {
    return '动物生灵';
  }
  if (/星空|银河|极光|月亮|月食|日出|日落|霞|彗星|流星|星云|太阳|暮色|晚霞|晨曦|星座|\b(aurora|milky way|galaxy|starry|moon|sunset|sunrise|eclipse|nebula|night sky)\b/i.test(text)) {
    return '星空极光';
  }
  if (/海|洋|岛|湾|礁|瀑布|湖|河|溪|江|冰川|冰山|浪|潮|珊瑚|港口|灯塔|峡湾|沙滩|海岸|\b(sea|ocean|island|bay|reef|waterfall|lake|river|stream|glacier|iceberg|wave|coast|beach|lighthouse|fjord|harbor)\b/i.test(text)) {
    return '海洋湖泊';
  }
  if (/城市|建筑|桥|塔|广场|街道|教堂|城堡|古城|老城|宫殿|博物馆|天际线|摩天|村落|寺庙|庙宇|屋顶|修道院|\b(city|bridge|tower|plaza|street|church|cathedral|castle|palace|museum|skyline|village|temple|monastery|architecture)\b/i.test(text)) {
    return '城市建筑';
  }
  if (/光|灯|节日|庆典|文化|艺术|烟花|花灯|雕塑|画|戏|传统|非遗|市集|热气球|帆船|\b(festival|lantern|fireworks|culture|art|balloon|sailboat|celebration)\b/i.test(text)) {
    return '人文光影';
  }
  return '自然风景';
}

/**
 * 拉取 Bing 中国区官方每日壁纸接口（最近 15~16 天）。
 *
 * @returns {Promise<Array<object>>} 格式化后的壁纸条目列表
 */
async function fetchBingZhCn() {
  const endpoints = [
    'https://cn.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=zh-CN',
    'https://cn.bing.com/HPImageArchive.aspx?format=js&idx=7&n=8&mkt=zh-CN',
  ];

  const collected = [];
  for (const endpoint of endpoints) {
    try {
      const resp = await fetch(endpoint, {
        signal: AbortSignal.timeout(10_000),
        headers: {
          'Accept-Language': 'zh-CN,zh;q=0.9',
          'User-Agent': 'Mozilla/5.0 (compatible; BingWallpaperDailyBot/1.0)',
        },
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      for (const img of json.images || []) {
        if (!img.urlbase || !(img.enddate || img.startdate)) continue;
        const rawDate = String(img.enddate || img.startdate);
        const date =
          rawDate.length === 8
            ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
            : rawDate;
        const title = (img.title || '每日精选壁纸').trim();
        const copyright = (img.copyright || title).trim();
        const copyrightLink =
          img.copyrightlink && /^https?:\/\//i.test(img.copyrightlink)
            ? img.copyrightlink
            : 'https://cn.bing.com';

        collected.push({
          urlbase: img.urlbase,
          title,
          copyright,
          copyrightLink,
          date,
          category: inferCategory(`${title} ${copyright}`),
          featured: collected.length % 2 === 0,
        });
      }
    } catch (err) {
      console.warn(`[Sync] 请求 ${endpoint} 失败:`, err?.message || err);
    }
  }
  return collected;
}

async function main() {
  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  const existing = fs.existsSync(DATA_PATH)
    ? JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'))
    : [];

  const fresh = await fetchBingZhCn();
  console.log(`[Sync] 本次从 Bing zh-CN 拉取到 ${fresh.length} 条记录。`);

  // 新拉取的中文官方数据优先，双维度去重（date + assetKey）
  const byDate = new Map();
  const seenAssets = new Set();

  for (const item of [...fresh, ...existing]) {
    if (!item?.urlbase || !item?.date) continue;
    if ((item.title || '').trim().toLowerCase() === 'download 4k') continue;
    const assetKey = extractAssetKey(item.urlbase);
    if (seenAssets.has(assetKey) || byDate.has(item.date)) continue;
    seenAssets.add(assetKey);
    byDate.set(item.date, {
      urlbase: item.urlbase,
      title: item.title,
      copyright: item.copyright,
      copyrightLink: item.copyrightLink || 'https://cn.bing.com',
      date: item.date,
      category: inferCategory(`${item.title} ${item.copyright}`),
      featured: Boolean(item.featured),
    });
  }

  const merged = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
  fs.writeFileSync(DATA_PATH, JSON.stringify(merged, null, 2) + '\n', 'utf8');

  const stats = renderAllMarkdown();
  console.log(`[Sync] 已写入 ${DATA_PATH}（共 ${stats.total} 期，${stats.monthCount} 个月度画册）。`);
}

main().catch((err) => {
  console.error('[Sync] 执行异常:', err);
  process.exit(1);
});
