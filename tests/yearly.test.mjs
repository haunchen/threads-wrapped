import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  LEGACY_STORAGE_KEY,
  listYears,
  pickDefaultYear,
  heatmapLayout,
  buildWrapped,
  saveWrapped,
  loadWrapped,
  clearWrapped
} from '../js/yearly.js';

function makePost(date, overrides = {}) {
  const local = new Date(`${date}T12:00:00`);
  return {
    timestamp: Math.floor(local.getTime() / 1000),
    date,
    hour: 12,
    weekday: local.getDay(),
    text: '',
    source: 'Threads',
    isReply: false,
    ...overrides
  };
}

function makeData(posts) {
  return { posts, likes: [], followers: [], following: [], username: 'me' };
}

// localStorage 是瀏覽器邊界，測試用記憶體版替身
function makeStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key)
  };
}

test('listYears：列出有貼文的年份，由小到大且不重複', () => {
  const posts = [makePost('2026-01-01'), makePost('2025-07-01'), makePost('2026-03-01')];

  assert.deepEqual(listYears(posts), [2025, 2026]);
});

test('listYears：忽略日期無法解析的貼文', () => {
  const posts = [makePost('2026-01-01'), makePost('2026-01-02', { date: 'NaN-NaN-NaN' })];

  assert.deepEqual(listYears(posts), [2026]);
});

test('預設年份：11 月時取最新年份', () => {
  assert.equal(pickDefaultYear([2025, 2026], new Date(2026, 10, 30)), 2026);
});

test('預設年份：1 月且最新年份是今年、還有更早年份時退回前一年', () => {
  assert.equal(pickDefaultYear([2025, 2026], new Date(2026, 0, 10)), 2025);
});

test('預設年份：2 月且最新年份是今年、還有更早年份時退回前一年', () => {
  assert.equal(pickDefaultYear([2025, 2026], new Date(2026, 1, 28)), 2025);
});

test('預設年份：1 月但只有今年的資料時取今年', () => {
  assert.equal(pickDefaultYear([2026], new Date(2026, 0, 10)), 2026);
});

test('預設年份：1 月但最新年份不是今年時不退回', () => {
  assert.equal(pickDefaultYear([2024, 2025], new Date(2026, 0, 10)), 2025);
});

test('預設年份：3 月時取最新年份', () => {
  assert.equal(pickDefaultYear([2025, 2026], new Date(2026, 2, 1)), 2026);
});

test('熱力圖：閏年且 1/1 為週六（2028）需要 54 週', () => {
  assert.equal(heatmapLayout(2028).weeks, 54);
});

test('熱力圖：2028 的起始週日為 2027-12-26', () => {
  const { firstSunday } = heatmapLayout(2028);

  assert.deepEqual(
    [firstSunday.getFullYear(), firstSunday.getMonth() + 1, firstSunday.getDate()],
    [2027, 12, 26]
  );
});

test('熱力圖：2026 需要 53 週', () => {
  assert.equal(heatmapLayout(2026).weeks, 53);
});

test('熱力圖：2026 的 yearStart 為 1/1、yearEnd 為 12/31', () => {
  const { yearStart, yearEnd } = heatmapLayout(2026);

  assert.deepEqual(
    [
      [yearStart.getFullYear(), yearStart.getMonth() + 1, yearStart.getDate()],
      [yearEnd.getFullYear(), yearEnd.getMonth() + 1, yearEnd.getDate()]
    ],
    [[2026, 1, 1], [2026, 12, 31]]
  );
});

test('熱力圖：2026 的起始週日為 2025-12-28', () => {
  const { firstSunday } = heatmapLayout(2026);

  assert.deepEqual(
    [firstSunday.getFullYear(), firstSunday.getMonth() + 1, firstSunday.getDate()],
    [2025, 12, 28]
  );
});

test('buildWrapped：每個年份各有一份只含當年的統計', () => {
  const data = makeData([makePost('2025-07-01'), makePost('2025-08-01'), makePost('2026-03-01')]);

  const wrapped = buildWrapped(data, new Date(2026, 10, 30));

  assert.deepEqual(
    { years: wrapped.years, posts2025: wrapped.byYear[2025].totalPosts, posts2026: wrapped.byYear[2026].totalPosts },
    { years: [2025, 2026], posts2025: 2, posts2026: 1 }
  );
});

test('buildWrapped：選定年份一開始等於預設年份', () => {
  const data = makeData([makePost('2025-07-01'), makePost('2026-01-03')]);

  const wrapped = buildWrapped(data, new Date(2026, 0, 10));

  assert.deepEqual(
    { defaultYear: wrapped.defaultYear, selectedYear: wrapped.selectedYear },
    { defaultYear: 2025, selectedYear: 2025 }
  );
});

test('buildWrapped：沒有任何貼文時拋出「這份資料裡沒有貼文」', () => {
  assert.throws(
    () => buildWrapped(makeData([]), new Date(2026, 10, 30)),
    { message: '這份資料裡沒有貼文' }
  );
});

test('buildWrapped：只有日期無法解析的貼文時拋出「這份資料裡沒有貼文」', () => {
  const data = makeData([makePost('2026-01-01', { date: 'NaN-NaN-NaN' })]);

  assert.throws(
    () => buildWrapped(data, new Date(2026, 10, 30)),
    { message: '這份資料裡沒有貼文' }
  );
});

test('buildWrapped：結果不含貼文原文', () => {
  const data = makeData([makePost('2026-03-01', { text: '這是一段不該被保存的獨特原文句子' })]);

  const serialized = JSON.stringify(buildWrapped(data, new Date(2026, 10, 30)));

  assert.equal(serialized.includes('這是一段不該被保存的獨特原文句子'), false);
});

test('儲存：存入後讀得回同一份資料', () => {
  const storage = makeStorage();
  const wrapped = { years: [2026], defaultYear: 2026, selectedYear: 2026, byYear: { 2026: { year: 2026 } } };

  saveWrapped(storage, wrapped);

  assert.deepEqual(loadWrapped(storage), wrapped);
});

test('儲存：只有舊版資料時視為沒有資料', () => {
  const storage = makeStorage({ [LEGACY_STORAGE_KEY]: '{"totalPosts":10}' });

  assert.equal(loadWrapped(storage), null);
});

test('儲存：讀取時清除舊版資料', () => {
  const storage = makeStorage({ [LEGACY_STORAGE_KEY]: '{"totalPosts":10}' });

  loadWrapped(storage);

  assert.equal(storage.getItem(LEGACY_STORAGE_KEY), null);
});

test('儲存：新舊 key 並存時讀得到新資料', () => {
  const wrapped = { years: [2026], defaultYear: 2026, selectedYear: 2026, byYear: { 2026: { year: 2026 } } };
  const storage = makeStorage({
    [LEGACY_STORAGE_KEY]: '{"totalPosts":10}',
    [STORAGE_KEY]: JSON.stringify(wrapped)
  });

  assert.deepEqual(loadWrapped(storage), wrapped);
});

test('儲存：存的不是合法 JSON 時回傳 null', () => {
  const storage = makeStorage({ [STORAGE_KEY]: '{壞掉的內容' });

  assert.equal(loadWrapped(storage), null);
});

test('儲存：存的不是合法 JSON 時清掉該 key', () => {
  const storage = makeStorage({ [STORAGE_KEY]: '{壞掉的內容' });

  loadWrapped(storage);

  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('儲存：形狀不符（沒有 byYear）時回傳 null', () => {
  const storage = makeStorage({ [STORAGE_KEY]: '{"years":[2026]}' });

  assert.equal(loadWrapped(storage), null);
});

test('儲存：形狀不符時清掉該 key', () => {
  const storage = makeStorage({ [STORAGE_KEY]: '{"years":[2026]}' });

  loadWrapped(storage);

  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('儲存：存的是 JSON null 時回傳 null', () => {
  const storage = makeStorage({ [STORAGE_KEY]: 'null' });

  assert.equal(loadWrapped(storage), null);
});

test('儲存：存的是 JSON null 時清掉該 key', () => {
  const storage = makeStorage({ [STORAGE_KEY]: 'null' });

  loadWrapped(storage);

  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('儲存：selectedYear 對不到 byYear 時回傳 null', () => {
  const wrapped = { years: [2026], defaultYear: 2026, selectedYear: 2025, byYear: { 2026: { year: 2026 } } };
  const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(wrapped) });

  assert.equal(loadWrapped(storage), null);
});

test('儲存：selectedYear 對不到 byYear 時清掉該 key', () => {
  const wrapped = { years: [2026], defaultYear: 2026, selectedYear: 2025, byYear: { 2026: { year: 2026 } } };
  const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(wrapped) });

  loadWrapped(storage);

  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('儲存：clearWrapped 之後讀不到資料', () => {
  const storage = makeStorage();
  const wrapped = { years: [2026], defaultYear: 2026, selectedYear: 2026, byYear: { 2026: { year: 2026 } } };
  saveWrapped(storage, wrapped);

  clearWrapped(storage);

  assert.equal(storage.getItem(STORAGE_KEY), null);
});
