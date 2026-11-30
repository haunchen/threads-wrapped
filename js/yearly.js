/**
 * yearly.js - 年度統計
 * 列出年份、決定預設年份、計算熱力圖版面、組出各年份的年度統計，以及 localStorage 讀寫
 */

import { Analyzer, postYear } from './analyzer.js';

export const STORAGE_KEY = 'threadsWrapped';
export const LEGACY_STORAGE_KEY = 'threadsStats';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * 列出有貼文的年份（本地時間），由小到大
 */
export function listYears(posts) {
  const years = new Set(posts.map(postYear).filter(Number.isInteger));
  return [...years].sort((a, b) => a - b);
}

/**
 * 預設年份：最新的年份；1–2 月時若最新年份是今年、而且還有更早的年份，退回前一個年份
 */
export function pickDefaultYear(years, now) {
  const latest = years[years.length - 1];
  const isJanOrFeb = now.getMonth() <= 1;
  if (isJanOrFeb && latest === now.getFullYear() && years.length > 1) {
    return years[years.length - 2];
  }
  return latest;
}

/**
 * 熱力圖版面：從 1/1 所在那週的週日開始，週數足以涵蓋整年
 */
export function heatmapLayout(year) {
  const yearStart = new Date(year, 0, 1);
  const yearEnd = new Date(year, 11, 31);
  const firstSunday = new Date(year, 0, 1 - yearStart.getDay());
  const daysInYear = Math.round((new Date(year + 1, 0, 1) - yearStart) / MS_PER_DAY);
  const weeks = Math.ceil((yearStart.getDay() + daysInYear) / 7);
  return { yearStart, yearEnd, firstSunday, weeks };
}

/**
 * 對每個有貼文的年份各算一份年度統計
 */
export function buildWrapped(data, now) {
  const years = listYears(data.posts || []);
  if (years.length === 0) {
    throw new Error('這份資料裡沒有貼文');
  }

  const byYear = {};
  for (const year of years) {
    byYear[year] = new Analyzer(data, year).analyze();
  }

  const defaultYear = pickDefaultYear(years, now);
  return { years, defaultYear, selectedYear: defaultYear, byYear };
}

export function saveWrapped(storage, wrapped) {
  storage.setItem(STORAGE_KEY, JSON.stringify(wrapped));
}

/**
 * 讀取年度統計；舊版工具留下的資料一律清除並視為沒有資料。
 * 存的內容無法解析、或形狀不是年度統計時，清掉該 key 並視為沒有資料
 */
export function loadWrapped(storage) {
  storage.removeItem(LEGACY_STORAGE_KEY);
  const json = storage.getItem(STORAGE_KEY);
  if (!json) return null;

  let wrapped;
  try {
    wrapped = JSON.parse(json);
  } catch {
    wrapped = null;
  }

  const isValid = wrapped !== null
    && typeof wrapped === 'object'
    && Array.isArray(wrapped.years)
    && wrapped.byYear !== null
    && typeof wrapped.byYear === 'object'
    && wrapped.byYear[wrapped.selectedYear] !== null
    && typeof wrapped.byYear[wrapped.selectedYear] === 'object';
  if (!isValid) {
    storage.removeItem(STORAGE_KEY);
    return null;
  }
  return wrapped;
}

export function clearWrapped(storage) {
  storage.removeItem(STORAGE_KEY);
}
