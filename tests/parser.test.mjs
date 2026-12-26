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

test('使用者名稱：資料夾外層多包一層資料夾時仍取出帳號', () => {
  const parser = new Parser();
  parser.findThreadsPath([
    { name: 'threads_and_replies.json', webkitRelativePath: 'threads-backup/threads-some.user-2026-11-29-AbCdEf12/threads/threads_and_replies.json' }
  ]);

  const result = parser.extractData(baseRaw());

  assert.equal(result.username, 'some.user');
});

test('使用者名稱：2026 根目錄 threads/ 沒有帳號資料夾名稱、個人資料檔與 Author 時為空字串', () => {
  const parser = new Parser();
  parser.findThreadsPath([
    { name: 'threads_and_replies.json', webkitRelativePath: 'threads/threads_and_replies.json' }
  ]);

  const result = parser.extractData(baseRaw());

  assert.equal(result.username, '');
});

test('使用者名稱：三個來源都取不到時為空字串', () => {
  const result = new Parser().extractData(baseRaw());

  assert.equal(result.username, '');
});

test('使用者名稱：個人資料檔的 Username 為空字串時改取 archived 的 Author', () => {
  const raw = baseRaw({
    'personal_information.json': {
      text_post_app_text_post_app_profile: [
        { string_map_data: { Username: { value: '' } } }
      ]
    },
    'archived_threads.json': {
      text_post_app_text_app_archived_posts: [
        { string_map_data: { Author: { value: 'from_archived' } } }
      ]
    }
  });

  const result = new Parser().extractData(raw);

  assert.equal(result.username, 'from_archived');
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

  assert.doesNotMatch(serialized, /secret@example\.com/);
  assert.doesNotMatch(serialized, /\+886900000000/);
});

test('2026 資料夾結構：根目錄 threads/ 可被辨識', () => {
  const found = new Parser().findThreadsPath([
    { name: 'threads_and_replies.json', webkitRelativePath: 'threads/threads_and_replies.json' }
  ]);

  assert.equal(found, true);
});

function jsonFile(path, content) {
  return {
    name: path.split('/').pop(),
    webkitRelativePath: path,
    text: async () => JSON.stringify(content)
  };
}

// node 沒有 FileReader，讀檔改用測試檔物件的 text()
function testParser() {
  const parser = new Parser();
  parser.readJsonFile = async file => JSON.parse(await file.text());
  return parser;
}

function exportFiles(threadsPath, extra = []) {
  return [
    ...Object.entries(baseRaw()).map(([name, content]) => jsonFile(threadsPath + name, content)),
    ...extra
  ];
}

test('資料夾上傳：另有同名檔時只取 Threads 資料夾裡的那一份', async () => {
  const root = 'threads-me-2026-11-29-abc/';
  const files = [
    jsonFile(`${root}other_threads_stuff/followers.json`, {
      text_post_app_text_post_app_followers: [{ string_list_data: [{ value: 'wrong', timestamp: 1 }] }]
    }),
    ...exportFiles(`${root}threads/`)
  ];

  const data = await testParser().parseFiles(files);

  assert.equal(data.followers.length, 0);
});

test('資料夾上傳：外層資料夾改名為 threads 時仍找得到檔案', async () => {
  const data = await testParser().parseFiles(exportFiles('threads/threads/'));

  assert.deepEqual(data.posts, []);
});

test('找不到 Threads 資料：錯誤訊息不綁 Instagram', async () => {
  const files = [{ name: 'other.json', webkitRelativePath: 'random/other.json' }];

  await assert.rejects(
    new Parser().parseFiles(files),
    { message: '找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP' }
  );
});

test('資料夾上傳：__MACOSX 裡的同名檔不當成 Threads 資料夾', () => {
  const parser = new Parser();
  const paths = [
    '__MACOSX/wrap/threads/threads_and_replies.json',
    'wrap/threads/threads_and_replies.json'
  ];

  parser.findThreadsPath(paths.map(webkitRelativePath => ({ webkitRelativePath })));

  assert.equal(parser.threadsPath, 'wrap/threads/');
});
