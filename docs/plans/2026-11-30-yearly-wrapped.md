# Threads Wrapped 年度化 Implementation Plan

Goal: 一份匯出資料可以涵蓋好幾年，工具依年份分別統計並可在結果頁切換，同時支援 2025 與 2026 兩種匯出格式，站上不再寫死 2025。

Done when: `TZ=Asia/Taipei node --test tests/*.test.mjs` 全綠；`grep -rn "threadsStats" js/` 只剩 `js/yearly.js` 的舊 key 常數；`grep -rn "2025" js/` 沒有輸出；Task 11 的瀏覽器驗收清單逐項通過（2026 新格式 zip 顯示 2025／2026 切換與原創／回覆拆分，2025 舊格式 zip 正常產生回顧且不顯示切換）。

Architecture: 新增純函式模組 `js/yearly.js`，負責列出年份、決定預設年份、計算熱力圖版面、對每個年份呼叫 `Analyzer` 組出年度統計，以及 localStorage 的讀寫。`Analyzer` 改成接收年份、只統計當年資料。上傳頁存一份 `{ years, defaultYear, selectedYear, byYear }`，故事頁與結果頁讀 `byYear[selectedYear]`；結果頁的年份切換只換讀取的那一份並重新渲染。

Tech Stack: 原生 JavaScript ES module、HTML、CSS；測試用 Node 22 內建的 `node:test`，不新增任何依賴。

Spec: `docs/specs/yearly-wrapped.md`

Context: `CONTEXT.md`

## Global Constraints

- 純前端靜態網站，不新增 npm 依賴、不新增 `package.json`。測試只用 Node 內建 `node:test` 與 `node:assert/strict`
- 測試指令固定為 `TZ=Asia/Taipei node --test tests/*.test.mjs`（時區固定，跨年邊界的測試才可重現）。執行時出現 `MODULE_TYPELESS_PACKAGE_JSON` 警告屬正常，不處理
- CSP 以 hash 白名單管 inline style 與 script：不得在 `innerHTML` 字串裡寫 `style="..."` 屬性，不得新增 inline `<script>` 或 `<style>`。樣式一律用 class 加外部 CSS；需要動態值時用 `element.style.xxx = ...`（CSSOM，不受 CSP 限制）
- 瀏覽器只保存統計數字，不保存貼文原文
- `personal_information.json` 只讀 `Username` 一欄，不讀 Email、電話等其他欄位
- localStorage 新 key：`threadsWrapped`；舊 key：`threadsStats`（讀取時一律清除、視為沒有資料）
- 年份以本地時間為準（貼文用 parser 算好的 `post.date` 前四碼，按讚與粉絲用 `new Date(timestamp * 1000).getFullYear()`）
- 畫面文案確切字串：`原創 {X} · 回覆 {Y}`、`今年新粉絲 +{X}`、`這份資料裡沒有貼文`、`找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP`
- 使用者可見文字用正體中文、台灣用語
- 真實匯出檔（`~/Downloads/instagram-frankchen.tw-2025-12-29-DvIHwj20.zip`、`/Volumes/Data_1T/UserData/Downloads/threads-frankchen.tw-2026-11-29-B5Pil94r.zip`）只用於本機驗收，不得複製進 repo、不得 commit

需求有疑慮之處（照原需求拆，未擴大範圍）：故事頁第 9 頁目前在粉絲「總數」前面顯示綠色「+」，跟第 13 頁原本的問題同類；設計只要求第 9 頁「維持總數、加一行今年新粉絲」，本 plan 不動那個「+」。

---

### Task 1: 解析 2026 匯出格式

Implements: `yearly-wrapped.md` #R1, #R2, #R9, #R12
Review: deep

Files:
- Modify: `js/parser.js`（`parseFiles()`、`extractData()`，新增 `extractUsername()`）
- Modify: `js/zip-handler.js`（`OPTIONAL_FILES`、`extractThreadsFiles()` 的錯誤訊息）
- Test: `tests/parser.test.mjs`

Interfaces:
- Consumes: 無
- Produces:
  - `Parser.extractData(rawData: Record<string, object>) → { posts: Post[], likes, followers, following, username: string }`，其中 `Post` 多一個欄位 `isReply: boolean | null`
  - `Parser.extractUsername(rawData) → string`（找不到回傳 `''`）
  - `Parser.findThreadsPath(files: Array<{ webkitRelativePath?: string, name: string }>) → boolean`（行為不變，測試會用到）

Done when: `TZ=Asia/Taipei node --test tests/parser.test.mjs` 輸出 `# fail 0`，且 `grep -n "Instagram 匯出" js/parser.js js/zip-handler.js` 沒有輸出。

Step 1: 寫失敗的測試

建立 `tests/parser.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Parser } from '../js/parser.js';

// Instagram 匯出把 UTF-8 位元組當成 Latin1 字元存放，測試資料照同樣方式編碼
function mojibake(text) {
  return String.fromCharCode(...new TextEncoder().encode(text));
}

function postsFile(medias) {
  return { text_post_app_text_posts: medias.map(media => ({ media: [media] })) };
}

function baseRaw(overrides = {}) {
  return {
    'threads_and_replies.json': postsFile([]),
    'liked_threads.json': { text_post_app_media_likes: [] },
    'followers.json': { text_post_app_text_post_app_followers: [] },
    'following.json': { text_post_app_text_post_app_following: [] },
    ...overrides
  };
}

test('2026 格式的回覆標示：is_reply 為 true 的貼文 isReply 為 true', () => {
  const raw = baseRaw({
    'threads_and_replies.json': postsFile([
      { creation_timestamp: 1767225600, title: 'a', text_app_post: { is_reply: true } }
    ])
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.posts[0].isReply, true);
});

test('2026 格式的回覆標示：is_reply 為 false 的貼文 isReply 為 false', () => {
  const raw = baseRaw({
    'threads_and_replies.json': postsFile([
      { creation_timestamp: 1767225600, title: 'a', text_app_post: { is_reply: false } }
    ])
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.posts[0].isReply, false);
});

test('2025 格式沒有回覆標示：isReply 為 null', () => {
  const raw = baseRaw({
    'threads_and_replies.json': postsFile([
      { creation_timestamp: 1767225600, title: 'a', text_app_post: { reply_control: 'everyone' } }
    ])
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.posts[0].isReply, null);
});

test('使用者名稱：優先取 personal_information.json 的 Username', () => {
  const raw = baseRaw({
    'personal_information.json': {
      text_post_app_text_post_app_profile: [
        { string_map_data: { Username: { value: 'from_profile' } } }
      ]
    },
    'archived_threads.json': {
      text_post_app_text_app_archived_posts: [
        { string_map_data: { Author: { value: 'from_archived' } } }
      ]
    }
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.username, 'from_profile');
});

test('使用者名稱：2025 格式取個人資料檔的「用戶名稱」', () => {
  const raw = baseRaw({
    'personal_information.json': {
      text_post_app_text_post_app_profile: [
        { string_map_data: { [mojibake('用戶名稱')]: { value: 'from_zh_profile' } } }
      ]
    }
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.username, 'from_zh_profile');
});

test('使用者名稱：沒有個人資料檔時取 archived 的 Author', () => {
  const raw = baseRaw({
    'archived_threads.json': {
      text_post_app_text_app_archived_posts: [
        { string_map_data: { Author: { value: 'from_author' } } }
      ]
    }
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.username, 'from_author');
});

test('使用者名稱：2025 格式取 archived 的「作者」', () => {
  const raw = baseRaw({
    'archived_threads.json': {
      text_post_app_text_app_archived_posts: [
        { string_map_data: { [mojibake('作者')]: { value: 'from_zuozhe' } } }
      ]
    }
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.username, 'from_zuozhe');
});

test('使用者名稱：資料夾名稱為 threads- 前綴時從資料夾取', () => {
  const parser = new Parser();
  parser.findThreadsPath([
    { name: 'threads_and_replies.json', webkitRelativePath: 'threads-some.user-2026-11-29-AbCdEf12/threads/threads_and_replies.json' }
  ]);

  const result = parser.extractData(baseRaw());

  assert.equal(result.username, 'some.user');
});

test('使用者名稱：資料夾名稱為 instagram- 前綴時從資料夾取', () => {
  const parser = new Parser();
  parser.findThreadsPath([
    { name: 'threads_and_replies.json', webkitRelativePath: 'instagram-old.user-2025-12-29-AbCdEf12/your_instagram_activity/threads/threads_and_replies.json' }
  ]);

  const result = parser.extractData(baseRaw());

  assert.equal(result.username, 'old.user');
});

test('個人資料檔：解析結果不含 Email 與電話', () => {
  const raw = baseRaw({
    'personal_information.json': {
      text_post_app_text_post_app_profile: [
        {
          string_map_data: {
            Username: { value: 'someone' },
            Email: { value: 'secret@example.com' },
            'Phone Number': { value: '+886900000000' }
          }
        }
      ]
    }
  });

  const serialized = JSON.stringify(new Parser().extractData(raw));

  assert.equal(serialized.includes('secret@example.com'), false);
  assert.equal(serialized.includes('+886900000000'), false);
});

test('2026 資料夾結構：根目錄 threads/ 可被辨識', () => {
  const found = new Parser().findThreadsPath([
    { name: 'threads_and_replies.json', webkitRelativePath: 'threads/threads_and_replies.json' }
  ]);

  assert.equal(found, true);
});

test('找不到 Threads 資料：錯誤訊息不綁 Instagram', async () => {
  const files = [{ name: 'other.json', webkitRelativePath: 'random/other.json' }];

  await assert.rejects(
    new Parser().parseFiles(files),
    { message: '找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP' }
  );
});
```

Step 2: 跑測試確認失敗

Run: `TZ=Asia/Taipei node --test tests/parser.test.mjs`
Expected: FAIL（isReply 為 undefined、Author／personal_information／threads- 前綴取不到名稱、錯誤訊息不符）

Step 3: 寫最小實作讓測試通過

`js/parser.js`：

把檔頭註解

```js
/**
 * parser.js - JSON 資料解析器
 * 處理 Instagram 匯出的 Threads 資料
 */
```

改成

```js
/**
 * parser.js - JSON 資料解析器
 * 處理 Meta 匯出的 Threads 資料（新舊兩種結構）
 */
```

`parseFiles()` 裡的錯誤訊息

```js
      throw new Error('找不到 Threads 資料。請確認上傳的是 Instagram 匯出資料夾。');
```

改成

```js
      throw new Error('找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP');
```

選用檔清單

```js
    const optionalFiles = [
      'archived_threads.json'
    ];
```

改成

```js
    const optionalFiles = [
      'archived_threads.json',
      'personal_information.json'
    ];
```

`extractData()` 裡的貼文物件

```js
          result.posts.push({
            timestamp: media.creation_timestamp,
            date: timestampToDate(media.creation_timestamp),
            hour: timestampToHour(media.creation_timestamp),
            weekday: timestampToWeekday(media.creation_timestamp),
            text: fixEncoding(media.title || ''),
            source: media.cross_post_source?.source_app || 'Threads'
          });
```

改成

```js
          const isReply = media.text_app_post?.is_reply;
          result.posts.push({
            timestamp: media.creation_timestamp,
            date: timestampToDate(media.creation_timestamp),
            hour: timestampToHour(media.creation_timestamp),
            weekday: timestampToWeekday(media.creation_timestamp),
            text: fixEncoding(media.title || ''),
            source: media.cross_post_source?.source_app || 'Threads',
            isReply: typeof isReply === 'boolean' ? isReply : null
          });
```

把 `extractData()` 裡從 `// 解析用戶名稱` 到 `return result;` 之前的整段

```js
    // 解析用戶名稱
    // 嘗試方法 1: 從 archived_threads.json 的「作者」欄位提取
    const archivedData = rawData['archived_threads.json'];
    if (archivedData?.text_post_app_text_app_archived_posts?.length > 0) {
      const firstPost = archivedData.text_post_app_text_app_archived_posts[0];
      if (firstPost.string_map_data) {
        for (const [key, data] of Object.entries(firstPost.string_map_data)) {
          const decodedKey = fixEncoding(key);
          if (decodedKey === '作者' && data?.value) {
            result.username = data.value;
            break;
          }
        }
      }
    }

    // 嘗試方法 2: 從資料夾名稱提取
    if (!result.username && this.threadsPath) {
      const match = this.threadsPath.match(/instagram-(.+?)-\d{4}-\d{2}-\d{2}/);
      if (match) {
        result.username = match[1];
      }
    }

```

改成

```js
    result.username = this.extractUsername(rawData);

```

並在 `extractData()` 之後、class 結尾 `}` 之前新增方法：

```js
  /**
   * 依序從個人資料檔、archived 作者欄位、資料夾名稱取得使用者名稱
   * 個人資料檔只讀 Username，不讀 Email、電話等其他欄位
   */
  extractUsername(rawData) {
    const profile = rawData['personal_information.json']?.text_post_app_text_post_app_profile?.[0];
    if (profile?.string_map_data) {
      for (const [key, data] of Object.entries(profile.string_map_data)) {
        const decodedKey = fixEncoding(key);
        if ((decodedKey === 'Username' || decodedKey === '用戶名稱') && data?.value) {
          return data.value;
        }
      }
    }

    const archived = rawData['archived_threads.json']?.text_post_app_text_app_archived_posts?.[0];
    if (archived?.string_map_data) {
      for (const [key, data] of Object.entries(archived.string_map_data)) {
        const decodedKey = fixEncoding(key);
        if ((decodedKey === 'Author' || decodedKey === '作者') && data?.value) {
          return data.value;
        }
      }
    }

    if (this.threadsPath) {
      const match = this.threadsPath.match(/(?:instagram|threads)-(.+?)-\d{4}-\d{2}-\d{2}/);
      if (match) return match[1];
    }

    return '';
  }
```

`js/zip-handler.js`：

```js
const OPTIONAL_FILES = ['archived_threads.json'];
```

改成

```js
const OPTIONAL_FILES = ['archived_threads.json', 'personal_information.json'];
```

```js
        throw new Error('ZIP 中找不到 Threads 資料。請確認上傳的是 Instagram 匯出的 ZIP 檔案。');
```

改成

```js
        throw new Error('找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP');
```

```js
      // 標準 Instagram 匯出格式
```

改成

```js
      // 舊匯出格式：your_instagram_activity/threads/
```

Step 4: 跑測試確認通過

Run: `TZ=Asia/Taipei node --test tests/parser.test.mjs`
Expected: PASS（`# fail 0`）

Step 5: Commit

```bash
git add js/parser.js js/zip-handler.js tests/parser.test.mjs
git commit -m "feat(parser): 支援 2026 匯出格式的回覆標示與使用者名稱來源"
```

---

### Task 2: Analyzer 只統計指定年份

Implements: `yearly-wrapped.md` #R3, #R4, #R5
Review: deep

Files:
- Modify: `js/analyzer.js`（`constructor()`、`analyze()`、`getPeakFollowerMonth()`、`getTopAITools()`，新增 `getPostBreakdown()`、`getNewFollowersThisYear()`）
- Test: `tests/analyzer.test.mjs`

Interfaces:
- Consumes: Task 1 的 `Post`（含 `date: 'YYYY-MM-DD'`、`timestamp`、`hour`、`weekday`、`text`、`isReply: boolean | null`）
- Produces:
  - `new Analyzer(data, year: number)`，`year` 必填
  - `Analyzer.analyze() → Stats`。`Stats` 保留既有所有欄位，並新增 `year: number`、`originalPosts: number | null`、`replyPosts: number | null`、`newFollowersThisYear: number`

這個 task 完成後，`js/upload.js` 仍以 `new Analyzer(data)` 呼叫（沒帶年份），上傳流程會暫時統計不到貼文，Task 4 會改掉這個呼叫點。Task 4 到 Task 7 之間，上傳頁已改存 `threadsWrapped`、結果頁要到 Task 8 才改讀新 key，結果頁會暫時顯示「沒有資料」，屬預期中的中間狀態，不要提前修。

Done when: `TZ=Asia/Taipei node --test tests/analyzer.test.mjs` 輸出 `# fail 0`。

Step 1: 寫失敗的測試

建立 `tests/analyzer.test.mjs`：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Analyzer } from '../js/analyzer.js';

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
```

Step 2: 跑測試確認失敗

Run: `TZ=Asia/Taipei node --test tests/analyzer.test.mjs`
Expected: FAIL（沒有篩年份、`year`／`originalPosts`／`newFollowersThisYear` 為 undefined、Kimi 未計數）

Step 3: 寫最小實作讓測試通過

`js/analyzer.js`：

在 `export class Analyzer {` 之前新增：

```js
// 取得 timestamp 在本地時間的年份
function localYear(timestamp) {
  return new Date(timestamp * 1000).getFullYear();
}

```

constructor

```js
  constructor(data) {
    this.posts = data.posts || [];
    this.likes = data.likes || [];
    this.followers = data.followers || [];
    this.following = data.following || [];
    this.username = data.username || '';
  }
```

改成

```js
  /**
   * @param {object} data - Parser.extractData() 的結果
   * @param {number} year - 要統計的年份（本地時間）
   */
  constructor(data, year) {
    this.year = year;
    this.posts = (data.posts || []).filter(post => Number(post.date.slice(0, 4)) === year);
    this.likes = (data.likes || []).filter(like => localYear(like.timestamp) === year);
    this.followers = data.followers || [];
    this.following = data.following || [];
    this.username = data.username || '';
  }
```

`analyze()` 的回傳

```js
    return {
      username: this.username,
      totalPosts: this.posts.length,
```

改成

```js
    return {
      year: this.year,
      username: this.username,
      totalPosts: this.posts.length,
      ...this.getPostBreakdown(),
      newFollowersThisYear: this.getNewFollowersThisYear(),
```

`getPeakFollowerMonth()` 裡

```js
    for (const follower of this.followers) {
      if (!follower.timestamp) continue;
```

改成

```js
    for (const follower of this.followers) {
      if (!follower.timestamp || localYear(follower.timestamp) !== this.year) continue;
```

在 `getPeakFollowerMonth()` 方法之後新增兩個方法：

```js
  /**
   * 原創與回覆的拆分；任何一篇缺回覆標示時回傳 null
   */
  getPostBreakdown() {
    if (this.posts.some(post => typeof post.isReply !== 'boolean')) {
      return { originalPosts: null, replyPosts: null };
    }
    const replyPosts = this.posts.filter(post => post.isReply).length;
    return { originalPosts: this.posts.length - replyPosts, replyPosts };
  }

  /**
   * 今年新粉絲：開始追蹤時間落在統計年份、目前仍在追蹤的人數
   */
  getNewFollowersThisYear() {
    return this.followers.filter(
      follower => follower.timestamp && localYear(follower.timestamp) === this.year
    ).length;
  }
```

`getTopAITools()` 的清單

```js
      { display: 'Antigravity', patterns: ['antigravity', '反重力'] }
    ];
```

改成

```js
      { display: 'Antigravity', patterns: ['antigravity', '反重力'] },
      { display: 'NotebookLM', patterns: ['notebooklm'] },
      { display: 'Kimi', patterns: ['kimi'] },
      { display: 'Manus', patterns: ['manus'] },
      { display: 'Nano Banana', patterns: ['nano banana'] }
    ];
```

Step 4: 跑測試確認通過

Run: `TZ=Asia/Taipei node --test tests/analyzer.test.mjs`
Expected: PASS（`# fail 0`）

Step 5: Commit

```bash
git add js/analyzer.js tests/analyzer.test.mjs
git commit -m "feat(analyzer): 依年份統計並新增原創／回覆拆分與今年新粉絲"
```

---

### Task 3: 年度統計模組 yearly.js

Implements: `yearly-wrapped.md` #R6, #R8, #R9, #R10, #R11
Review: deep

Files:
- Create: `js/yearly.js`
- Test: `tests/yearly.test.mjs`

Interfaces:
- Consumes: Task 2 的 `new Analyzer(data, year).analyze() → Stats`
- Produces:
  - `STORAGE_KEY = 'threadsWrapped'`、`LEGACY_STORAGE_KEY = 'threadsStats'`
  - `listYears(posts: Post[]) → number[]`（由小到大、不重複）
  - `pickDefaultYear(years: number[], now: Date) → number`
  - `heatmapLayout(year: number) → { yearStart: Date, yearEnd: Date, firstSunday: Date, weeks: number }`
  - `buildWrapped(data, now: Date) → Wrapped`，`Wrapped = { years: number[], defaultYear: number, selectedYear: number, byYear: Record<number, Stats> }`；沒有任何貼文時 throw `Error('這份資料裡沒有貼文')`
  - `saveWrapped(storage: Storage, wrapped: Wrapped) → void`
  - `loadWrapped(storage: Storage) → Wrapped | null`（一律先清除舊 key）
  - `clearWrapped(storage: Storage) → void`

Done when: `TZ=Asia/Taipei node --test tests/yearly.test.mjs` 輸出 `# fail 0`。

Step 1: 寫失敗的測試

建立 `tests/yearly.test.mjs`：

```js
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
    removeItem: key => items.delete(key),
    has: key => items.has(key)
  };
}

test('listYears：列出有貼文的年份，由小到大且不重複', () => {
  const posts = [makePost('2026-01-01'), makePost('2025-07-01'), makePost('2026-03-01')];

  assert.deepEqual(listYears(posts), [2025, 2026]);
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

  assert.equal(storage.has(LEGACY_STORAGE_KEY), false);
});

test('儲存：clearWrapped 之後讀不到資料', () => {
  const storage = makeStorage({ [STORAGE_KEY]: '{"years":[2026]}' });

  clearWrapped(storage);

  assert.equal(loadWrapped(storage), null);
});
```

Step 2: 跑測試確認失敗

Run: `TZ=Asia/Taipei node --test tests/yearly.test.mjs`
Expected: FAIL（`Cannot find module` …`js/yearly.js`）

Step 3: 寫最小實作讓測試通過

建立 `js/yearly.js`：

```js
/**
 * yearly.js - 年度統計
 * 列出年份、決定預設年份、計算熱力圖版面、組出各年份的年度統計，以及 localStorage 讀寫
 */

import { Analyzer } from './analyzer.js';

export const STORAGE_KEY = 'threadsWrapped';
export const LEGACY_STORAGE_KEY = 'threadsStats';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * 列出有貼文的年份（本地時間），由小到大
 */
export function listYears(posts) {
  const years = new Set(posts.map(post => Number(post.date.slice(0, 4))));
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
 * 讀取年度統計；舊版工具留下的資料一律清除並視為沒有資料
 */
export function loadWrapped(storage) {
  storage.removeItem(LEGACY_STORAGE_KEY);
  const json = storage.getItem(STORAGE_KEY);
  return json ? JSON.parse(json) : null;
}

export function clearWrapped(storage) {
  storage.removeItem(STORAGE_KEY);
}
```

Step 4: 跑測試確認通過

Run: `TZ=Asia/Taipei node --test tests/*.test.mjs`
Expected: PASS（`# fail 0`，三個測試檔都綠）

Step 5: Commit

```bash
git add js/yearly.js tests/yearly.test.mjs
git commit -m "feat(yearly): 新增年度統計模組與預設年份、熱力圖版面、儲存邏輯"
```

---

### Task 4: 上傳頁與故事頁改用年度統計

Implements: `yearly-wrapped.md` #R6, #R7, #R9, #R10, #R11

Files:
- Modify: `js/upload.js`（import、`handleZipFile()`、`handleFiles()`）
- Modify: `js/story-bootstrap.js`

Interfaces:
- Consumes: Task 3 的 `buildWrapped(data, now)`、`saveWrapped(storage, wrapped)`、`loadWrapped(storage)`
- Produces: 無

Done when: `node --check js/upload.js && node --check js/story-bootstrap.js` 無錯誤；`grep -n "threadsStats\|Analyzer" js/upload.js js/story-bootstrap.js` 沒有輸出；`TZ=Asia/Taipei node --test tests/*.test.mjs` 仍為 `# fail 0`。

Step 1: 改 `js/upload.js` 的 import

```js
import { Analyzer } from './analyzer.js';
```

改成

```js
import { buildWrapped, saveWrapped } from './yearly.js';
```

Step 2: 改 `handleZipFile()` 的分析與儲存

```js
      // 分析資料
      this.updateProgress(90, '正在分析統計資料...');
      const analyzer = new Analyzer(data);
      const stats = analyzer.analyze();

      // 準備故事流數據
      this.updateProgress(95, '正在準備故事流...');
      const peakData = analyzer.getPeakFollowerMonth();

      // 擴充 stats 物件
      stats.firstPostDate = analyzer.getFirstPostDate();
      stats.mostActiveDayCount = analyzer.getMostActiveDayCount();
      stats.peakFollowerMonth = peakData.peakFollowerMonth;
      stats.peakFollowerGain = peakData.peakFollowerGain;

      this.updateProgress(100, '完成！');

      // 儲存資料到 localStorage
      localStorage.setItem('threadsStats', JSON.stringify(stats));
```

改成（沒有貼文時 `buildWrapped` 會拋出「這份資料裡沒有貼文」，由既有的 catch 顯示錯誤並回到上傳頁）：

```js
      // 依年份分析
      this.updateProgress(90, '正在分析統計資料...');
      const wrapped = buildWrapped(data, new Date());

      this.updateProgress(100, '完成！');

      // 儲存年度統計到 localStorage
      saveWrapped(localStorage, wrapped);
```

Step 3: 改 `handleFiles()` 的分析與儲存

```js
      // 分析資料
      this.updateProgress(50, '正在分析統計資料...');
      const analyzer = new Analyzer(data);
      const stats = analyzer.analyze();

      // 準備故事流數據
      this.updateProgress(80, '正在準備故事流...');
      const peakData = analyzer.getPeakFollowerMonth();

      // 擴充 stats 物件
      stats.firstPostDate = analyzer.getFirstPostDate();
      stats.mostActiveDayCount = analyzer.getMostActiveDayCount();
      stats.peakFollowerMonth = peakData.peakFollowerMonth;
      stats.peakFollowerGain = peakData.peakFollowerGain;

      this.updateProgress(100, '完成！');

      // 儲存資料到 localStorage
      localStorage.setItem('threadsStats', JSON.stringify(stats));
```

改成

```js
      // 依年份分析
      this.updateProgress(50, '正在分析統計資料...');
      const wrapped = buildWrapped(data, new Date());

      this.updateProgress(100, '完成！');

      // 儲存年度統計到 localStorage
      saveWrapped(localStorage, wrapped);
```

Step 4: 改 `js/story-bootstrap.js`

檔頭註解

```js
 * 從 localStorage 讀取統計資料並初始化故事引擎
```

改成

```js
 * 從 localStorage 讀取選定年份的年度統計並初始化故事引擎
```

import

```js
import { modal } from './modal.js';
```

改成

```js
import { modal } from './modal.js';
import { loadWrapped } from './yearly.js';
```

讀取段落

```js
  // 從 localStorage 讀取 stats
  const statsJson = localStorage.getItem('threadsStats');
  if (!statsJson) {
    modal.showNoData();
    return;
  }

  const stats = JSON.parse(statsJson);
```

改成

```js
  // 讀取年度統計，播放選定年份
  const wrapped = loadWrapped(localStorage);
  if (!wrapped) {
    modal.showNoData();
    return;
  }

  const stats = wrapped.byYear[wrapped.selectedYear];
```

Step 5: 驗證

Run: `node --check js/upload.js && node --check js/story-bootstrap.js && grep -n "threadsStats\|Analyzer" js/upload.js js/story-bootstrap.js; TZ=Asia/Taipei node --test tests/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"`
Expected: grep 沒有輸出；`# fail 0`

Step 6: Commit

```bash
git add js/upload.js js/story-bootstrap.js
git commit -m "feat(upload): 上傳時建立各年份統計，故事頁播放選定年份"
```

---

### Task 5: 故事頁年份動態化與結尾改用今年新粉絲

Implements: `yearly-wrapped.md` #R4, #R8

Files:
- Modify: `js/stories/pages/Page01Opening.js`
- Modify: `js/stories/pages/Page08Keywords.js`
- Modify: `js/stories/pages/Page13Ending.js`

Interfaces:
- Consumes: Task 2 的 `Stats.year`、`Stats.newFollowersThisYear`
- Produces: 無

Done when: `grep -n "2025" js/stories/pages/*.js` 沒有輸出；三個檔 `node --check` 無錯誤。

Step 1: `Page01Opening.js`

```js
 * "你的 2025 Threads 之旅"
```

改成

```js
 * "你的 {年份} Threads 之旅"
```

```js
          <p class="subtitle">你的 2025</p>
```

改成

```js
          <p class="subtitle">你的 ${this.stats.year}</p>
```

Step 2: `Page08Keywords.js`

```js
      : ['Threads', '2025', '精彩'];
```

改成

```js
      : ['Threads', String(this.stats.year), '精彩'];
```

Step 3: `Page13Ending.js`

```js
 * "這就是你的 2025"
```

改成

```js
 * "這就是你的 {年份}"
```

```js
        <h1 class="ending-title">這就是你的 2025</h1>
```

改成

```js
        <h1 class="ending-title">這就是你的 ${this.stats.year}</h1>
```

```js
            <span class="value">+${this.stats.followersCount.toLocaleString()}</span>
            <span class="label">追蹤者</span>
```

改成

```js
            <span class="value">+${this.stats.newFollowersThisYear.toLocaleString()}</span>
            <span class="label">今年新粉絲</span>
```

Step 4: 驗證

Run: `grep -n "2025" js/stories/pages/*.js; for f in js/stories/pages/Page01Opening.js js/stories/pages/Page08Keywords.js js/stories/pages/Page13Ending.js; do node --check "$f" || echo "FAIL $f"; done`
Expected: 沒有任何輸出

Step 5: Commit

```bash
git add js/stories/pages/Page01Opening.js js/stories/pages/Page08Keywords.js js/stories/pages/Page13Ending.js
git commit -m "feat(story): 故事頁年份改為動態，結尾改顯示今年新粉絲"
```

---

### Task 6: 故事頁顯示原創／回覆拆分與今年新粉絲

Implements: `yearly-wrapped.md` #R4, #R5

Files:
- Modify: `js/stories/pages/Page03TotalPosts.js`
- Modify: `js/stories/pages/Page09Followers.js`
- Modify: `css/stories.css`

Interfaces:
- Consumes: Task 2 的 `Stats.originalPosts`、`Stats.replyPosts`（`number | null`）、`Stats.newFollowersThisYear`
- Produces: 無

Done when: 兩個頁面檔 `node --check` 無錯誤；`grep -n "posts-breakdown\|new-followers" css/stories.css` 各有輸出。畫面效果在 Task 11 驗收。

Step 1: `Page03TotalPosts.js` 的 render

```js
      <div class="number-display">
        <span class="big-number" data-target="${this.stats.totalPosts}">0</span>
        <span class="unit">篇</span>
      </div>
      <div class="post-icons"></div>
```

改成

```js
      <div class="number-display">
        <span class="big-number" data-target="${this.stats.totalPosts}">0</span>
        <span class="unit">篇</span>
      </div>
      ${this.stats.originalPosts === null ? '' : `<p class="posts-breakdown">原創 ${this.stats.originalPosts.toLocaleString()} · 回覆 ${this.stats.replyPosts.toLocaleString()}</p>`}
      <div class="post-icons"></div>
```

Step 2: `Page03TotalPosts.js` 的 animateIn

```js
    // 數字跳動計數
    const numEl = el.querySelector('.big-number');
    this.animateNumber(numEl, this.stats.totalPosts, 2000);
```

改成

```js
    // 數字跳動計數
    const numEl = el.querySelector('.big-number');
    this.animateNumber(numEl, this.stats.totalPosts, 2000);

    // 原創與回覆拆分（舊格式沒有這一行）
    el.querySelector('.posts-breakdown')?.classList.add('visible');
```

Step 3: `Page09Followers.js` 的 render

```js
        <span class="unit">追蹤者</span>
      </div>
      <div class="crowd-animation">
```

改成

```js
        <span class="unit">追蹤者</span>
      </div>
      <p class="new-followers">今年新粉絲 +${this.stats.newFollowersThisYear.toLocaleString()}</p>
      <div class="crowd-animation">
```

Step 4: `Page09Followers.js` 的 animateIn

```js
    const growthDisplay = el.querySelector('.growth-display');
    growthDisplay.classList.add('visible');
```

改成

```js
    const growthDisplay = el.querySelector('.growth-display');
    growthDisplay.classList.add('visible');
    el.querySelector('.new-followers').classList.add('visible');
```

Step 5: `css/stories.css`，在

```css
.page-total-posts .number-display.visible {
  animation: fadeUp 0.6s ease forwards;
}
```

之後插入

```css

.page-total-posts .posts-breakdown,
.page-followers .new-followers {
  margin-top: 12px;
  font-size: 18px;
  color: #888;
  opacity: 0;
}

.page-total-posts .posts-breakdown.visible,
.page-followers .new-followers.visible {
  animation: fadeUp 0.6s ease forwards;
}
```

Step 6: 驗證

Run: `node --check js/stories/pages/Page03TotalPosts.js && node --check js/stories/pages/Page09Followers.js && grep -c "posts-breakdown\|new-followers" css/stories.css`
Expected: 最後一行輸出 `4`

Step 7: Commit

```bash
git add js/stories/pages/Page03TotalPosts.js js/stories/pages/Page09Followers.js css/stories.css
git commit -m "feat(story): 發文頁顯示原創／回覆拆分，粉絲頁顯示今年新粉絲"
```

---

### Task 7: 結果頁渲染年份、熱力圖與新數字

Implements: `yearly-wrapped.md` #R4, #R5, #R8

Files:
- Modify: `result.html`（年份文字、Posts／Followers 小字、年份切換容器）
- Modify: `css/result.css`（`.heatmap`、`.bottom-stat`、新增 `.bottom-stat .sub`、`.year-switcher`）
- Modify: `js/renderer.js`（import、`render()`、`renderHeatmap()`、`renderBottomStats()`，新增 `renderYear()`、`update()`）

Interfaces:
- Consumes: Task 3 的 `heatmapLayout(year)`；Task 2 的 `Stats.year`、`originalPosts`、`replyPosts`、`newFollowersThisYear`
- Produces:
  - `Renderer.update(stats: Stats) → void`：以另一份年度統計重新渲染圖上所有資料（不重建 tooltip、不重綁事件）
  - DOM：`#year-switcher`（預設 `hidden`，位於 `.actions` 之前、下載圖片範圍之外）

Done when: `node --check js/renderer.js` 無錯誤；`grep -n "2025" result.html` 只剩 meta keywords 那一行；`grep -n "repeat(53" css/result.css` 沒有輸出。畫面效果在 Task 11 驗收。

Step 1: `result.html` 年份文字加 id、清空寫死的年份

```html
                  <text
                    x="50%"
                    y="42"
```

改成

```html
                  <text
                    id="year-text"
                    x="50%"
                    y="42"
```

```html
                    font-weight="800"
                  >
                    2025
                  </text>
```

改成

```html
                    font-weight="800"
                  ></text>
```

Step 2: `result.html` Posts 與 Followers 加小字

```html
                <div class="value" id="total-posts">0</div>
```

改成

```html
                <div class="value" id="total-posts">0</div>
                <div class="sub" id="posts-breakdown"></div>
```

```html
                <div class="value" id="followers-count">0</div>
```

改成

```html
                <div class="value" id="followers-count">0</div>
                <div class="sub" id="new-followers"></div>
```

Step 3: `result.html` 加年份切換容器

```html
        <div class="actions">
```

改成

```html
        <div class="year-switcher" id="year-switcher" hidden></div>
        <div class="actions">
```

Step 4: `css/result.css`

```css
.heatmap {
  display: grid;
  grid-template-columns: repeat(53, 1fr);
  gap: 2px;
  flex: 1;
}
```

改成（欄數由 `renderHeatmap()` 依年份設定）

```css
.heatmap {
  display: grid;
  gap: 2px;
  flex: 1;
}
```

```css
.bottom-stat {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  padding: 16px;
```

改成

```css
.bottom-stat {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  padding: 12px 16px;
```

```css
.bottom-stat .emoji {
  font-size: 24px;
  line-height: 1.1;
}
```

改成

```css
.bottom-stat .emoji {
  font-size: 24px;
  line-height: 1.1;
}

.bottom-stat .sub {
  font-size: 10px;
  color: #888888;
  margin-top: 4px;
  line-height: 1;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bottom-stat .sub:empty {
  display: none;
}
```

```css
/* Actions */
.actions {
```

改成

```css
/* Year switcher */
.year-switcher {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  flex-shrink: 0;
}

.year-switcher[hidden] {
  display: none;
}

.year-switcher button {
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: transparent;
  color: #888888;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.year-switcher button.active {
  background: #FFFFFF;
  border-color: #FFFFFF;
  color: #000000;
}

/* Actions */
.actions {
```

Step 5: `js/renderer.js` import 與 render

```js
export class Renderer {
```

改成

```js
import { heatmapLayout } from './yearly.js';

export class Renderer {
```

```js
    // 填入基本數據
    this.renderUsername();
    this.renderTopStats();
```

改成

```js
    // 填入基本數據
    this.renderUsername();
    this.renderYear();
    this.renderTopStats();
```

在 `renderUsername()` 方法之後新增：

```js
  /**
   * 渲染年份
   */
  renderYear() {
    const el = document.getElementById('year-text');
    if (el) {
      el.textContent = String(this.stats.year);
    }
  }

  /**
   * 換成另一份年度統計並重新渲染（年份切換用）
   */
  update(stats) {
    this.stats = stats;
    this.renderUsername();
    this.renderYear();
    this.renderTopStats();
    this.renderWeeklyChart();
    this.renderHeatmap();
    this.renderLists();
    this.renderBottomStats();
    this.animateNumbers();
    this.animateWeeklyBars();
    this.animateHeatmap();
  }
```

Step 6: `js/renderer.js` 熱力圖改依年份計算

```js
    const yearStart = new Date(2025, 0, 1);
    const yearEnd = new Date(2025, 11, 31);
    const firstSunday = new Date(2024, 11, 29); // 2025-01-01 是週三，所以從 2024-12-29 週日開始
    const totalWeeks = 53;
```

改成

```js
    const { yearStart, yearEnd, firstSunday, weeks: totalWeeks } = heatmapLayout(this.stats.year);
    heatmap.style.gridTemplateColumns = `repeat(${totalWeeks}, 1fr)`;
```

Step 7: `js/renderer.js` 底部統計加小字

`renderBottomStats()` 裡

```js
    for (const [id, value] of Object.entries(elements)) {
      const el = document.getElementById(id);
      if (el) {
        if (typeof value === 'number') {
          el.dataset.target = value;
          el.textContent = '0';
        } else {
          el.textContent = value;
        }
      }
    }
  }
```

改成

```js
    for (const [id, value] of Object.entries(elements)) {
      const el = document.getElementById(id);
      if (el) {
        if (typeof value === 'number') {
          el.dataset.target = value;
          el.textContent = '0';
        } else {
          el.textContent = value;
        }
      }
    }

    // 原創與回覆拆分（舊格式沒有回覆標示時留空，CSS 會隱藏）
    const breakdown = document.getElementById('posts-breakdown');
    if (breakdown) {
      breakdown.textContent = this.stats.originalPosts === null
        ? ''
        : `原創 ${this.stats.originalPosts.toLocaleString()} · 回覆 ${this.stats.replyPosts.toLocaleString()}`;
    }

    // 今年新粉絲
    const newFollowers = document.getElementById('new-followers');
    if (newFollowers) {
      newFollowers.textContent = `今年新粉絲 +${this.stats.newFollowersThisYear.toLocaleString()}`;
    }
  }
```

Step 8: 驗證

Run: `node --check js/renderer.js && grep -n "2025" result.html; grep -n "repeat(53" css/result.css`
Expected: `grep -n "2025" result.html` 只輸出 meta keywords 那一行；`repeat(53` 沒有輸出

Step 9: Commit

```bash
git add result.html css/result.css js/renderer.js
git commit -m "feat(result): 結果頁年份與熱力圖依選定年份渲染，新增拆分與今年新粉絲"
```

---

### Task 8: 結果頁年份切換、下載檔名與重新產生

Implements: `yearly-wrapped.md` #R7, #R8, #R10

Files:
- Modify: `js/result.js`（import、`constructor()`、`init()`、`downloadImage()`、`restart()`，新增 `renderYearSwitcher()`、`selectYear()`）

Interfaces:
- Consumes: Task 3 的 `loadWrapped(storage)`、`saveWrapped(storage, wrapped)`、`clearWrapped(storage)`；Task 7 的 `Renderer.update(stats)` 與 `#year-switcher`
- Produces: 無

Done when: `node --check js/result.js` 無錯誤；`grep -rn "threadsStats" js/` 只輸出 `js/yearly.js` 的 `LEGACY_STORAGE_KEY` 那一行；`grep -n "2025" js/result.js` 沒有輸出。

Step 1: import

```js
import { modal } from './modal.js';
```

改成

```js
import { modal } from './modal.js';
import { loadWrapped, saveWrapped, clearWrapped } from './yearly.js';
```

Step 2: constructor

```js
    this.stats = null;
    this.renderer = null;
```

改成

```js
    this.wrapped = null;
    this.stats = null;
    this.renderer = null;
    this.yearSwitcher = document.getElementById('year-switcher');
```

Step 3: init

```js
    // 從 localStorage 讀取 stats
    const statsJson = localStorage.getItem('threadsStats');
    if (!statsJson) {
      modal.showNoData();
      return;
    }

    this.stats = JSON.parse(statsJson);
    console.log('Stats loaded:', this.stats);

    // 渲染統計資料
    this.renderer = new Renderer(this.stats);
    await this.renderer.render();
```

改成

```js
    // 讀取年度統計
    this.wrapped = loadWrapped(localStorage);
    if (!this.wrapped) {
      modal.showNoData();
      return;
    }

    this.stats = this.wrapped.byYear[this.wrapped.selectedYear];
    console.log('Stats loaded:', this.stats);

    // 渲染統計資料
    this.renderer = new Renderer(this.stats);
    await this.renderer.render();
    this.renderYearSwitcher();
```

Step 4: 在 `initEventListeners()` 的 JSDoc 註解（`/**` 開頭、內容為「初始化事件監聽」那段）之前新增兩個方法，不要插進 JSDoc 與方法本體之間

```js
  /**
   * 年份切換：只有兩個以上年份時顯示
   */
  renderYearSwitcher() {
    if (!this.yearSwitcher || this.wrapped.years.length < 2) return;

    this.yearSwitcher.innerHTML = '';
    for (const year of this.wrapped.years) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(year);
      btn.dataset.year = String(year);
      btn.classList.toggle('active', year === this.wrapped.selectedYear);
      btn.addEventListener('click', () => this.selectYear(year));
      this.yearSwitcher.appendChild(btn);
    }
    this.yearSwitcher.hidden = false;
  }

  /**
   * 切換選定年份並重新渲染
   */
  selectYear(year) {
    if (year === this.wrapped.selectedYear) return;

    this.wrapped.selectedYear = year;
    saveWrapped(localStorage, this.wrapped);

    this.stats = this.wrapped.byYear[year];
    this.renderer.update(this.stats);

    for (const btn of this.yearSwitcher.querySelectorAll('button')) {
      btn.classList.toggle('active', Number(btn.dataset.year) === year);
    }
  }

```

Step 5: downloadImage 的帳號名稱寫回所有年份

```js
      if (userInput && userInput.trim()) {
        this.stats.username = userInput.trim();
        // 更新頁面上的用戶名稱
        const usernameEl = document.getElementById('username');
        if (usernameEl) {
          usernameEl.textContent = `@${this.stats.username}`;
        }
        // 更新 localStorage
        localStorage.setItem('threadsStats', JSON.stringify(this.stats));
      } else {
        this.stats.username = 'user';
      }
```

改成

```js
      if (userInput && userInput.trim()) {
        const username = userInput.trim();
        for (const year of this.wrapped.years) {
          this.wrapped.byYear[year].username = username;
        }
        // 更新頁面上的用戶名稱
        const usernameEl = document.getElementById('username');
        if (usernameEl) {
          usernameEl.textContent = `@${username}`;
        }
        saveWrapped(localStorage, this.wrapped);
      } else {
        // 取消輸入時所有年份都用 user，切換年份後再下載不會重複詢問
        for (const year of this.wrapped.years) {
          this.wrapped.byYear[year].username = 'user';
        }
      }
```

Step 6: 下載檔名

```js
      link.download = `threads-wrapped-2025-${this.stats.username}.png`;
```

改成

```js
      link.download = `threads-wrapped-${this.stats.year}-${this.stats.username}.png`;
```

Step 7: restart

```js
    // 清除 localStorage
    localStorage.removeItem('threadsStats');
```

改成

```js
    // 清除年度統計
    clearWrapped(localStorage);
```

Step 8: 驗證

Run: `node --check js/result.js && grep -rn "threadsStats" js/; grep -n "2025" js/result.js`
Expected: 只輸出 `js/yearly.js:` 開頭、含 `LEGACY_STORAGE_KEY` 的一行

Step 9: Commit

```bash
git add js/result.js
git commit -m "feat(result): 結果頁加入年份切換，下載檔名帶選定年份"
```

---

### Task 9: 匯出說明、隱私頁與 sitemap

Implements: `yearly-wrapped.md` #R13

Files:
- Modify: `faq.html`（FAQ JSON-LD 與「如何取得我的 Threads 資料」的 HTML 答案）
- Modify: `README.md`（步驟一、技術架構、本地開發）
- Modify: `privacy.html`（本地處理機制清單、最後更新日期）
- Modify: `sitemap.xml`（lastmod 與檔頭註解）

Interfaces:
- Consumes: 無
- Produces: 無

Done when: `grep -n "去年\|2025/1/1" faq.html README.md` 沒有輸出；`grep -c "所有時間" faq.html` 輸出 `2`；`grep -n "personal_information" privacy.html` 有一行；`grep -c "$(date +%F)" sitemap.xml` 輸出 `5`。

Step 1: `faq.html` 的 JSON-LD

```
「帳號管理中心」；2) 點擊「你的資訊和權限」
```

改成

```
「帳號管理中心」（Meta 帳號管理中心）；2) 點擊「你的資訊和權限」
```

```
4) 自訂資料選「Threads」，日期範圍選「去年」或自訂 2025/1/1~2025/12/31，格式選「JSON」；
```

改成

```
4) 自訂資料選「Threads」，日期範圍選「所有時間」，格式選「JSON」（工具會自動依年份分開統計）；
```

Step 2: `faq.html` 的 HTML 答案

```html
              <strong>第一步：前往帳號管理中心</strong><br />
              開啟 Instagram → 個人頁面 →
              右上角「三」→「帳號管理中心」→「你的資訊和權限」
```

改成

```html
              <strong>第一步：前往 Meta 帳號管理中心</strong><br />
              可以從 Instagram 進入：個人頁面 →
              右上角「三」→「帳號管理中心」→「你的資訊和權限」
```

```html
              • 日期範圍：選擇「去年」或自訂 2025/1/1~2025/12/31<br />
```

改成

```html
              • 日期範圍：選擇「所有時間」（工具會自動依年份分開統計）<br />
```

Step 3: `README.md` 步驟一

```markdown
1. 開啟 Instagram App
2. 前往「設定和動態」→「帳號管理中心」→「你的資訊和權限」→「下載你的資訊」
3. 選擇「部分資訊」
4. 只勾選「Threads」
5. 選擇格式為「JSON」、日期範圍「所有時間」
6. 提交申請，等待 Instagram 寄送下載連結（通常幾分鐘到幾小時）
```

改成

```markdown
1. 前往 Meta 帳號管理中心（可以從 Instagram App 進入：「設定和動態」→「帳號管理中心」）
2. 「你的資訊和權限」→「匯出你的資訊」
3. 只勾選「Threads」
4. 格式選「JSON」、日期範圍選「所有時間」（工具會自動依年份分開統計）
5. 提交申請，等待通知後下載壓縮檔（通常幾分鐘到幾小時）
```

Step 4: `README.md` 技術架構與本地開發

```
│   ├── analyzer.js     # 統計分析引擎
```

改成

```
│   ├── analyzer.js     # 統計分析引擎（單一年份）
│   ├── yearly.js       # 年度統計：年份清單、預設年份、熱力圖版面、儲存
```

```bash
# 開啟瀏覽器
open http://localhost:8000
```

改成

```bash
# 開啟瀏覽器
open http://localhost:8000

# 執行單元測試（Node 22 以上）
TZ=Asia/Taipei node --test tests/*.test.mjs
```

Step 5: `privacy.html` 本地處理機制

```html
            <li><strong>資料分析</strong>：使用 JavaScript 計算統計資料</li>
```

改成

```html
            <li><strong>資料分析</strong>：使用 JavaScript 計算統計資料</li>
            <li>
              <strong>帳號名稱</strong>：從匯出資料的 personal_information.json
              只讀取 Username 欄位，Email、電話等其他個人資料不會被讀取
            </li>
```

最後更新日期：先執行 `date +'%Y 年 %-m 月 %-d 日'` 取得今天日期，把

```html
          <p class="content-meta">最後更新：2026 年 1 月 2 日</p>
```

的日期換成該輸出。

Step 6: `sitemap.xml`

先執行 `date +%F` 取得今天日期（格式 `YYYY-MM-DD`），把檔內所有 `2026-01-04`（檔頭註解 1 處、`<lastmod>` 4 處）換成該日期（Edit 使用 `replace_all: true`）。

Step 7: 驗證

Run: `grep -n "去年\|2025/1/1" faq.html README.md; grep -c "所有時間" faq.html; grep -n "personal_information" privacy.html; grep -c "$(date +%F)" sitemap.xml`
Expected: 第一個 grep 沒有輸出；接著輸出 `2`；一行含 `personal_information`；`5`

Step 8: Commit

```bash
git add faq.html README.md privacy.html sitemap.xml
git commit -m "docs: 匯出說明統一為所有時間，隱私頁說明個人資料檔只讀 Username"
```

---

### Task 10: 靜態頁面年份與搜尋關鍵字

Implements: `yearly-wrapped.md` #R14

Files:
- Modify: `index.html`（meta keywords、JSON-LD `softwareVersion`、移除年份 SVG）
- Modify: `css/upload.css`（移除 `.year-svg-header` 規則）
- Modify: `story.html`（meta keywords）
- Modify: `result.html`（meta keywords）
- Modify: `llms.txt`（關鍵字）

Interfaces:
- Consumes: 無
- Produces: 無

Done when: `grep -rn "2025" --include='*.html' --include='*.js' --include='*.txt' --include='*.css' .` 的每一行都同時含 `2026`（`--include` 的值一定要加引號，否則 zsh 會報 `no matches found` 而 grep 根本沒跑）；`grep -n "year-svg-header" index.html css/upload.css` 沒有輸出。

Step 1: `index.html` keywords

```
Threads Wrapped 2025, Threads 統計分析
```

改成

```
Threads Wrapped 2026, Threads Wrapped 2025, Threads 統計分析
```

```
Threads stats 2025,
```

改成

```
Threads stats 2026, Threads stats 2025,
```

Step 2: `index.html` JSON-LD

```
    "softwareVersion": "2025",
```

改成

```
    "softwareVersion": "2026",
```

Step 3: `index.html` 移除首頁年份 SVG

```html
        <h1>Threads Wrapped</h1>
        <svg class="year-svg-header" viewBox="0 0 150 60" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="yearGradientHeader" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#FFFFFF" />
              <stop offset="100%" stop-color="#888888" />
            </linearGradient>
          </defs>
          <text x="50%" y="48" text-anchor="middle" fill="url(#yearGradientHeader)" font-family="Inter, sans-serif"
            font-size="48" font-weight="800">2025</text>
        </svg>
      </div>
```

改成

```html
        <h1>Threads Wrapped</h1>
      </div>
```

Step 4: `css/upload.css` 移除兩處 `.year-svg-header` 規則

```css
.logo-header .year-svg-header {
  width: 150px;
  height: 60px;
  display: block;
  margin: 0 auto;
}

```

刪除（整段連同後面的空行）。

```css
  .logo-header .year-svg-header {
    width: 120px;
    height: 48px;
  }

```

刪除（整段連同後面的空行）。

Step 5: `story.html` 與 `result.html` keywords

兩個檔各把

```
Threads Wrapped 2025
```

改成

```
Threads Wrapped 2026, Threads Wrapped 2025
```

Step 6: `llms.txt`

```
Threads Wrapped 2025, Threads 統計分析
```

改成

```
Threads Wrapped 2026, Threads Wrapped 2025, Threads 統計分析
```

Step 7: 驗證

Run: `grep -rn "2025" --include='*.html' --include='*.js' --include='*.txt' --include='*.css' . | grep -v "2026"; grep -n "year-svg-header" index.html css/upload.css`
Expected: 兩個指令都沒有輸出

Step 8: Commit

```bash
git add index.html css/upload.css story.html result.html llms.txt
git commit -m "chore(seo): 靜態頁不綁年份，關鍵字同時涵蓋 2026 與 2025"
```

---

### Task 11: 瀏覽器端到端驗收

Implements: `yearly-wrapped.md` #R1, #R2, #R5, #R7, #R8, #R10

Files: 無

Interfaces:
- Consumes: Task 1–10 的全部成果
- Produces: 無

Done when: 下列驗收清單逐項通過，並在報告中逐項附上觀察結果（截圖或 DOM 讀值）。

Step 1: 啟動本機伺服器

Run: `python3 -m http.server 8000`（在 repo 根目錄，背景執行）
Expected: `Serving HTTP on :: port 8000`

Step 2: 2026 新格式 zip

在 Chrome 開 `http://localhost:8000/`，用上傳彈窗的 ZIP 選項上傳 `/Volumes/Data_1T/UserData/Downloads/threads-frankchen.tw-2026-11-29-B5Pil94r.zip`。逐項確認：

1. 故事頁第 1 頁顯示「你的 2026」，帳號為 `@frankchen.tw`
2. 第 3 頁發文數下方出現「原創 X · 回覆 Y」，且 X + Y 等於發文數
3. 第 9 頁出現「今年新粉絲 +X」
4. 第 13 頁標題「這就是你的 2026」，粉絲那格為「+X」、標籤「今年新粉絲」
5. 結果頁大字年份 2026；圖片下方出現 2025、2026 兩個年份按鈕，2026 為 active
6. Posts 格下方有「原創 X · 回覆 Y」，Followers 格下方有「今年新粉絲 +X」，小字沒有溢出卡片
7. 熱力圖有 53 欄，2026-11 之前有色塊、12 月大多空白
8. 點 2025：大字變 2025、數字與熱力圖跟著變（2025 年 6 月前空白）；重新整理後仍停在 2025
9. 在 2025 下按「下載圖片」：檔名為 `threads-wrapped-2025-frankchen.tw.png`，圖片內沒有年份按鈕
10. 按「重新播放」：故事頁第 1 頁顯示「你的 2025」

Step 3: 2025 舊格式 zip

按「重新產生」回首頁，上傳 `~/Downloads/instagram-frankchen.tw-2025-12-29-DvIHwj20.zip`。逐項確認：

1. 回顧正常產生，年份 2025，帳號 `@frankchen.tw`
2. 結果頁沒有年份按鈕
3. 故事頁第 3 頁與結果頁 Posts 格都沒有「原創 · 回覆」那一行

Step 4: 資料夾上傳（2026 解壓後）

用資料夾選項上傳 2026 zip 解壓後的資料夾，確認結果與 Step 2 第 5 項相同（年份按鈕 2025、2026）。解壓後的資料夾已存在於 `/private/tmp/claude-501/-Users-haunchenchen-Projects-threads-wrapped/c709b540-5ffd-4cca-8be5-618158b17d44/scratchpad/export2026`（不存在時解壓到同一位置），不得解壓到 repo 內。

Chrome 的檔案選擇視窗無法用點擊操作；上傳 zip 或資料夾時，用 Chrome 擴充工具的檔案上傳功能（`mcp__claude-in-chrome__file_upload`）對 `index.html` 的 zip／資料夾 `<input type="file">` 送檔。工具不支援資料夾上傳時，這一步改由使用者手動操作，並在報告中註明。

Step 5: 殘留舊版資料

在結果頁的 DevTools console 執行 `localStorage.clear(); localStorage.setItem('threadsStats', '{"totalPosts":1}')`，重新整理 `result.html`。確認：顯示「沒有資料」提示，且 `localStorage.getItem('threadsStats')` 回傳 `null`。

Step 6: 找不到 Threads 資料

上傳一個不含 `threads/` 資料夾的 zip（例如在 scratchpad 用 `zip` 壓一個只有 `hello.txt` 的檔）。確認錯誤訊息為「錯誤：找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP」，並回到上傳頁。

Step 7: 收尾

停止 Step 1 的伺服器。確認 `git status` 沒有任何真實匯出檔或測試用 zip 被加入。
