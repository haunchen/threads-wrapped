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
