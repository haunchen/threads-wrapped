/**
 * Page03TotalPosts.js - 總發文數頁
 * "今年你發了..."
 */

import { StoryPage } from '../StoryPage.js';

export default class Page03TotalPosts extends StoryPage {
  render() {
    const el = super.render();
    el.classList.add('page-total-posts');
    const { originalPosts, replyPosts } = this.stats;
    const breakdown = originalPosts === null
      ? ''
      : `<p class="posts-breakdown">原創 ${originalPosts.toLocaleString()} · 回覆 ${replyPosts.toLocaleString()}</p>`;
    el.innerHTML = `
      <p class="label">今年你發了...</p>
      <div class="number-display">
        <span class="big-number" data-target="${this.stats.totalPosts}">0</span>
        <span class="unit">篇</span>
      </div>
      ${breakdown}
      <div class="post-icons"></div>
    `;
    return el;
  }

  async animateIn(el) {
    el.classList.add('active');

    // 標籤淡入
    const label = el.querySelector('.label');
    label.classList.add('visible');

    await this.delay(300);

    // 數字區塊顯示
    const numberDisplay = el.querySelector('.number-display');
    numberDisplay.classList.add('visible');

    // 數字跳動計數
    const numEl = el.querySelector('.big-number');
    this.animateNumber(numEl, this.stats.totalPosts, 2000);

    // originalPosts 為 null 時不輸出拆分那一行，這裡就略過
    el.querySelector('.posts-breakdown')?.classList.add('visible');

    // 貼文圖示飛入
    await this.delay(500);
    const icons = el.querySelector('.post-icons');
    const iconCount = 10;
    for (let i = 0; i < iconCount; i++) {
      const icon = document.createElement('div');
      icon.className = 'post-icon';
      icon.style.animationDelay = `${i * 100}ms`;
      icons.appendChild(icon);
    }
  }
}
