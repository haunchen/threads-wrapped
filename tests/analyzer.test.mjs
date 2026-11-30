import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Analyzer, postYear } from '../js/analyzer.js';

function toTimestamp(localDateTime) {
  return Math.floor(new Date(localDateTime).getTime() / 1000);
}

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

function makeLike(localDateTime) {
  return { username: 'friend', timestamp: toTimestamp(localDateTime) };
}

function makeFollower(localDateTime) {
  return { name: 'f', username: 'f', timestamp: toTimestamp(localDateTime) };
}

function makeData(overrides = {}) {
  return { posts: [], likes: [], followers: [], following: [], username: 'me', ...overrides };
}

test('年份篩選：發文數只算指定年份的貼文', () => {
  const data = makeData({
    posts: [makePost('2025-03-01'), makePost('2025-04-01'), makePost('2026-05-01')]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.totalPosts, 1);
});

test('年份篩選：按讚數只算指定年份的按讚', () => {
  const data = makeData({
    posts: [makePost('2026-05-01')],
    likes: [makeLike('2025-06-01T10:00:00'), makeLike('2026-06-01T10:00:00'), makeLike('2026-07-01T10:00:00')]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.totalLikes, 2);
});

// 以下兩個跨年測試的預期值依賴測試指令的 TZ=Asia/Taipei
test('本地時間跨年：本地日期為 2026-01-01 的貼文算在 2026', () => {
  // UTC 2025-12-31 16:30 = 台北 2026-01-01 00:30
  const data = makeData({
    posts: [makePost('2026-01-01', { timestamp: Date.UTC(2025, 11, 31, 16, 30) / 1000, hour: 0 })]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.totalPosts, 1);
});

test('本地時間跨年：UTC 仍在 2025 的按讚依本地時間算在 2026', () => {
  const data = makeData({
    posts: [makePost('2026-01-01')],
    likes: [{ username: 'friend', timestamp: Date.UTC(2025, 11, 31, 16, 30) / 1000 }]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.totalLikes, 1);
});

test('粉絲總數：不受年份影響', () => {
  const data = makeData({
    posts: [makePost('2026-05-01')],
    followers: [makeFollower('2025-03-01T10:00:00'), makeFollower('2026-03-01T10:00:00'), makeFollower('2026-04-01T10:00:00')]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.followersCount, 3);
});

test('今年新粉絲：只算開始追蹤時間落在指定年份的粉絲', () => {
  const data = makeData({
    posts: [makePost('2026-05-01')],
    followers: [makeFollower('2025-03-01T10:00:00'), makeFollower('2026-03-01T10:00:00'), makeFollower('2026-04-01T10:00:00')]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.newFollowersThisYear, 2);
});

test('漲粉高峰月：只在指定年份內挑', () => {
  const data = makeData({
    posts: [makePost('2026-05-01')],
    followers: [
      makeFollower('2025-03-01T10:00:00'),
      makeFollower('2025-03-02T10:00:00'),
      makeFollower('2025-03-03T10:00:00'),
      makeFollower('2026-05-01T10:00:00'),
      makeFollower('2026-05-02T10:00:00')
    ]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(
    { month: stats.peakFollowerMonth, gain: stats.peakFollowerGain },
    { month: '5 月', gain: 2 }
  );
});

test('首篇發文日：為指定年份的第一篇', () => {
  const data = makeData({
    posts: [makePost('2025-06-13'), makePost('2026-02-14'), makePost('2026-01-05')]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.firstPostDate, '1 月 5 日');
});

test('原創與回覆：有回覆標示時分別計數', () => {
  const data = makeData({
    posts: [
      makePost('2026-01-01', { isReply: false }),
      makePost('2026-01-02', { isReply: true }),
      makePost('2026-01-03', { isReply: true })
    ]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(
    { originalPosts: stats.originalPosts, replyPosts: stats.replyPosts, totalPosts: stats.totalPosts },
    { originalPosts: 1, replyPosts: 2, totalPosts: 3 }
  );
});

test('原創與回覆：缺回覆標示時兩者皆為 null', () => {
  const data = makeData({
    posts: [makePost('2025-01-01', { isReply: null }), makePost('2025-01-02', { isReply: null })]
  });

  const stats = new Analyzer(data, 2025).analyze();

  assert.deepEqual(
    { originalPosts: stats.originalPosts, replyPosts: stats.replyPosts },
    { originalPosts: null, replyPosts: null }
  );
});

test('原創與回覆：同年份回覆標示有 true 也有 null 時兩者皆為 null', () => {
  const data = makeData({
    posts: [makePost('2026-01-01', { isReply: true }), makePost('2026-01-02', { isReply: null })]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(
    { originalPosts: stats.originalPosts, replyPosts: stats.replyPosts },
    { originalPosts: null, replyPosts: null }
  );
});

test('年度統計帶有年份', () => {
  const data = makeData({ posts: [makePost('2026-05-01')] });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.year, 2026);
});

test('AI 工具：2026 新增的工具會被計數', () => {
  const data = makeData({
    posts: [makePost('2026-05-01', { text: '今天用 Kimi 寫了一份報告' })]
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(stats.topAITools, [{ name: 'Kimi', count: 1 }]);
});

test('postYear：取貼文本地日期的年份', () => {
  assert.equal(postYear(makePost('2025-12-31')), 2025);
});

test('postYear：日期無法解析時為 NaN', () => {
  assert.equal(postYear(makePost('2025-12-31', { date: 'NaN-NaN-NaN' })), NaN);
});

function likesFrom(counts) {
  return Object.entries(counts).flatMap(([username, n]) =>
    Array.from({ length: n }, () => ({ username, timestamp: toTimestamp('2026-06-01T10:00:00') }))
  );
}

test('Top 互動對象：已知帳號時排除自己，第 4 名遞補', () => {
  const data = makeData({
    username: 'me',
    posts: [makePost('2026-05-01')],
    likes: likesFrom({ me: 9, a: 5, b: 4, c: 3 })
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(stats.topInteractions.map(i => i.username), ['@a', '@b', '@c']);
});

test('Top 互動對象：比對自己的帳號不分大小寫、忽略開頭的 @', () => {
  const data = makeData({
    username: '@Me',
    posts: [makePost('2026-05-01')],
    likes: likesFrom({ me: 9, a: 5 })
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(stats.topInteractions.map(i => i.username), ['@a']);
});

test('Top 互動對象：帳號未知時不排除任何人', () => {
  const data = makeData({
    username: '',
    posts: [makePost('2026-05-01')],
    likes: likesFrom({ me: 9, a: 5 })
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.deepEqual(stats.topInteractions.map(i => i.username), ['@me', '@a']);
});

test('按讚數：按讚自己的貼文仍計入總數', () => {
  const data = makeData({
    username: 'me',
    posts: [makePost('2026-05-01')],
    likes: likesFrom({ me: 2, a: 1 })
  });

  const stats = new Analyzer(data, 2026).analyze();

  assert.equal(stats.totalLikes, 3);
});
