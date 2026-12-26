import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZipHandler } from '../js/zip-handler.js';

const NEEDED = [
  'threads_and_replies.json',
  'liked_threads.json',
  'followers.json',
  'following.json',
  'archived_threads.json',
  'personal_information.json'
];

function entries(paths) {
  return paths.map(filename => ({ filename, directory: false }));
}

test('ZIP：另有同名檔時只取 Threads 資料夾裡的那一份', () => {
  const list = entries([
    'personal_information/personal_information/personal_information.json',
    'other_threads/followers.json',
    ...NEEDED.map(name => `your_instagram_activity/threads/${name}`)
  ]);
  const handler = new ZipHandler();

  const threadsPath = handler.findThreadsPath(list);
  const found = handler.findRequiredFiles(list, threadsPath);

  assert.equal(threadsPath, 'your_instagram_activity/threads/');
  assert.deepEqual(
    found.map(f => f.entry.filename).sort(),
    NEEDED.map(name => `your_instagram_activity/threads/${name}`).sort()
  );
});

test('ZIP：2026 格式根目錄 threads/ 的檔案都找得到', () => {
  const list = entries(NEEDED.map(name => `threads/${name}`));
  const handler = new ZipHandler();

  const found = handler.findRequiredFiles(list, handler.findThreadsPath(list));

  assert.equal(found.length, NEEDED.length);
});

test('ZIP：多包一層資料夾的 2026 格式找得到，且不認 __MACOSX 與 ._ 檔', () => {
  const wrapper = 'threads-fakeuser-2026-01-01';
  const list = entries([
    `__MACOSX/${wrapper}/threads/threads_and_replies.json`,
    `${wrapper}/threads/._threads_and_replies.json`,
    ...NEEDED.map(name => `${wrapper}/threads/${name}`)
  ]);
  const handler = new ZipHandler();

  const threadsPath = handler.findThreadsPath(list);

  assert.equal(threadsPath, `${wrapper}/threads/`);
  assert.equal(handler.findRequiredFiles(list, threadsPath).length, NEEDED.length);
});

test('ZIP：只有 __MACOSX 裡有 Threads 路徑時視為找不到', () => {
  const list = entries([
    '__MACOSX/wrap/threads/._threads_and_replies.json',
    '__MACOSX/wrap/threads/threads_and_replies.json',
    '__MACOSX/wrap/your_instagram_activity/threads/._followers.json'
  ]);

  assert.equal(new ZipHandler().findThreadsPath(list), null);
});

test('ZIP：檔名只是結尾相同時不當成 Threads 資料夾', () => {
  const list = entries(['wrap/threads/old_threads_and_replies.json']);

  assert.equal(new ZipHandler().findThreadsPath(list), null);
});
