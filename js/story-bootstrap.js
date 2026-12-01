/**
 * 故事流啟動器
 * 從 localStorage 讀取選定年份的年度統計並初始化故事引擎
 */

import { StoryEngine } from './stories/StoryEngine.js';
import { modal } from './modal.js';
import { loadWrapped } from './yearly.js';

document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('story-container');

  // 讀取年度統計，播放選定年份
  const wrapped = loadWrapped(localStorage);
  if (!wrapped) {
    modal.showNoData();
    return;
  }

  const stats = wrapped.byYear[wrapped.selectedYear];
  console.log('Stats loaded:', stats);

  try {
    // 初始化故事引擎
    const storyEngine = new StoryEngine(container, stats);
    await storyEngine.init();
    console.log('Story engine initialized');

    // 監聽故事結束事件
    storyEngine.onComplete = () => {
      window.location.href = 'result.html';
    };

    // 監聽 showSummary 事件（從 Page13 觸發）
    window.addEventListener('showSummary', () => {
      window.location.href = 'result.html';
    });

  } catch (error) {
    console.error('Story flow error:', error);
    // 用 DOM API 組畫面：CSP 不允許 inline style 與 onclick，錯誤訊息以純文字放入
    const wrapper = document.createElement('div');
    wrapper.className = 'story-error';
    const card = document.createElement('div');
    card.className = 'story-error__card';
    const title = document.createElement('h2');
    title.textContent = '載入故事流時發生錯誤';
    const message = document.createElement('p');
    message.textContent = error.message;
    const home = document.createElement('a');
    home.className = 'story-error__button';
    home.href = 'index.html';
    home.textContent = '返回首頁';
    card.append(title, message, home);
    wrapper.append(card);
    container.replaceChildren(wrapper);
  }
});
