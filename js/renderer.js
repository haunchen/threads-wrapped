/**
 * renderer.js - 結果渲染與動畫
 * 將分析結果渲染到頁面並添加動畫效果
 */

import { heatmapLayout } from './yearly.js';
import { escapeHTML } from './xss-utils.js';

export class Renderer {
  constructor(stats) {
    this.stats = stats;
    // 動畫計時器：update() 換年份時要能一次清掉，避免舊年份的計時器晚寫入
    this.intervals = new Set();
    this.timeouts = new Set();
  }

  /**
   * 渲染所有結果
   */
  async render() {
    // 一次性的 tooltip 初始化與事件綁定
    this.renderContent();
    this.initHeatmapTooltip();
    this.bindHeatmapTooltipEvents();
    this.initWeeklyTooltip();
    this.bindWeeklyTooltipEvents();

    // 執行動畫
    await this.animateAll();
  }

  /**
   * 依目前的 stats 渲染所有資料區塊（render 與 update 共用）
   */
  renderContent() {
    this.renderUsername();
    this.renderYear();
    this.renderTopStats();
    this.renderWeeklyChart();
    this.renderHeatmap();
    this.renderLists();
    this.renderBottomStats();
  }

  /**
   * 渲染用戶名稱
   */
  renderUsername() {
    const el = document.getElementById('username');
    if (el && this.stats.username) {
      el.textContent = `@${this.stats.username}`;
    }
  }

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
    this.clearAnimations();
    this.stats = stats;
    this.renderContent();
    this.animateContent();
  }

  /**
   * 複製一份供截圖用的畫面：數字直接填最終值（畫面上可能還在跳動），原畫面不受影響
   * 長條圖、熱力圖、區塊淡入的中途狀態由 .screenshot-mode 樣式蓋掉
   */
  createSnapshot(container) {
    const clone = container.cloneNode(true);
    clone.style.transform = 'none';
    clone.classList.add('screenshot-mode');
    clone.querySelectorAll('[data-target]').forEach((el) => {
      const target = parseInt(el.dataset.target);
      if (!isNaN(target)) el.textContent = target.toLocaleString();
    });
    return clone;
  }

  /**
   * 清掉所有進行中的動畫計時器
   */
  clearAnimations() {
    this.intervals.forEach((id) => clearInterval(id));
    this.intervals.clear();
    this.timeouts.forEach((id) => clearTimeout(id));
    this.timeouts.clear();
  }

  /**
   * 渲染頂部統計
   */
  renderTopStats() {
    const mostActiveDay = document.getElementById('most-active-day');
    const longestStreak = document.getElementById('longest-streak');

    if (mostActiveDay) {
      mostActiveDay.textContent = this.stats.mostActiveDay;
    }

    if (longestStreak) {
      longestStreak.textContent = `${this.stats.longestStreak} 天`;
    }
  }

  /**
   * 渲染每週圖表
   */
  renderWeeklyChart() {
    const container = document.getElementById('weekly-chart');
    if (!container) return;

    container.innerHTML = '';
    const original = this.stats.weeklyDistribution;
    // 調整順序：週日移到最前面 [Mon,Tue,Wed,Thu,Fri,Sat,Sun] → [Sun,Mon,Tue,Wed,Thu,Fri,Sat]
    const distribution = [original[6], ...original.slice(0, 6)];
    const dayNames = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

    const maxIdx = distribution.reduce((maxI, curr, i, arr) =>
      curr.count > arr[maxI].count ? i : maxI, 0);

    distribution.forEach((day, i) => {
      const bar = document.createElement('div');
      bar.className = 'weekly-bar' + (i === maxIdx ? ' active' : '');
      bar.style.height = `${Math.max(day.percentage, 10)}%`;
      bar.dataset.height = `${Math.max(day.percentage, 10)}%`;
      bar.dataset.dayName = dayNames[i];
      bar.dataset.count = day.count;
      container.appendChild(bar);
    });

    // 標記最活躍的一天
    const labels = document.querySelectorAll('.weekly-labels span');
    labels.forEach((label, i) => {
      label.classList.toggle('active', i === maxIdx);
    });
  }

  /**
   * 渲染熱力圖
   */
  renderHeatmap() {
    const heatmap = document.getElementById('heatmap');
    const monthsContainer = document.getElementById('heatmap-months');

    if (!heatmap || !monthsContainer) return;

    heatmap.innerHTML = '';
    monthsContainer.innerHTML = '';

    const activity = this.stats.dailyActivity;

    // 計算活動等級
    const getLevel = (count) => {
      if (count === 0) return 0;
      if (count <= 5) return 1;
      if (count <= 15) return 2;
      if (count <= 30) return 3;
      if (count <= 50) return 4;
      return 5;
    };

    // 格式化日期
    const formatDate = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    const { yearStart, yearEnd, firstSunday, weeks: totalWeeks } = heatmapLayout(this.stats.year);
    heatmap.style.gridTemplateColumns = `repeat(${totalWeeks}, 1fr)`;

    let cellIndex = 0;

    for (let week = 0; week < totalWeeks; week++) {
      const weekDiv = document.createElement('div');
      weekDiv.className = 'heatmap-week';

      for (let day = 0; day < 7; day++) {
        const cell = document.createElement('div');
        cell.className = 'heatmap-cell';
        cell.dataset.index = cellIndex++;

        const currentDate = new Date(firstSunday);
        currentDate.setDate(firstSunday.getDate() + week * 7 + day);
        const dateStr = formatDate(currentDate);

        if (currentDate < yearStart || currentDate > yearEnd) {
          cell.classList.add('empty');
        } else {
          const count = activity[dateStr] || 0;
          const level = getLevel(count);
          if (level > 0) {
            cell.classList.add(`level-${level}`);
          }
          cell.dataset.date = dateStr;
          cell.dataset.count = count;
        }

        weekDiv.appendChild(cell);
      }

      heatmap.appendChild(weekDiv);
    }

    // 月份標籤
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    months.forEach((month) => {
      const span = document.createElement('span');
      span.textContent = month;
      monthsContainer.appendChild(span);
    });
  }

  /**
   * 渲染列表（Top 互動對象、年度關鍵字）
   */
  renderLists() {
    // Top 互動對象
    const interactionsContainer = document.getElementById('top-interactions');
    if (interactionsContainer) {
      interactionsContainer.innerHTML = '';
      this.stats.topInteractions.forEach((item, i) => {
        const div = document.createElement('div');
        div.className = 'list-item';
        div.innerHTML = `
          <div class="list-rank">${i + 1}</div>
          <div class="list-content">
            <div class="list-name">${escapeHTML(item.username)}</div>
          </div>
        `;
        interactionsContainer.appendChild(div);
      });

      // 如果沒有資料，顯示預設
      if (this.stats.topInteractions.length === 0) {
        interactionsContainer.innerHTML = '<div class="list-item"><div class="list-name list-empty">尚無資料</div></div>';
      }
    }

    // 年度關鍵字
    const keywordsContainer = document.getElementById('top-keywords');
    if (keywordsContainer) {
      keywordsContainer.innerHTML = '';
      this.stats.topKeywords.forEach((keyword, i) => {
        const div = document.createElement('div');
        div.className = 'list-item';
        div.innerHTML = `
          <div class="list-rank">${i + 1}</div>
          <div class="list-content">
            <div class="list-name">${escapeHTML(keyword)}</div>
          </div>
        `;
        keywordsContainer.appendChild(div);
      });

      // 如果沒有資料，顯示預設
      if (this.stats.topKeywords.length === 0) {
        keywordsContainer.innerHTML = '<div class="list-item"><div class="list-name list-empty">尚無資料</div></div>';
      }
    }

    // 常用 AI 工具
    const aiToolsContainer = document.getElementById('top-ai-tools');
    if (aiToolsContainer) {
      aiToolsContainer.innerHTML = '';
      this.stats.topAITools.forEach((tool, i) => {
        const div = document.createElement('div');
        div.className = 'list-item';
        div.innerHTML = `
          <div class="list-rank">${i + 1}</div>
          <div class="list-content">
            <div class="list-name">${escapeHTML(tool.name)}</div>
          </div>
        `;
        aiToolsContainer.appendChild(div);
      });

      // 如果沒有資料，顯示預設
      if (this.stats.topAITools.length === 0) {
        aiToolsContainer.innerHTML = '<div class="list-item"><div class="list-name list-empty">尚無資料</div></div>';
      }
    }
  }

  /**
   * 渲染底部統計
   */
  renderBottomStats() {
    const elements = {
      'total-posts': this.stats.totalPosts,
      'total-words': this.stats.totalWords,
      'total-likes': this.stats.totalLikes,
      'followers-count': this.stats.followersCount,
      'personality': this.stats.personality,
      'favorite-emoji': this.stats.favoriteEmoji
    };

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
      const { originalPosts, replyPosts } = this.stats;
      breakdown.textContent = typeof originalPosts === 'number' && typeof replyPosts === 'number'
        ? `原創 ${originalPosts.toLocaleString()} · 回覆 ${replyPosts.toLocaleString()}`
        : '';
    }

    // 今年新粉絲（不是數字時留空，CSS 會隱藏）
    const newFollowers = document.getElementById('new-followers');
    if (newFollowers) {
      const added = this.stats.newFollowersThisYear;
      newFollowers.textContent = typeof added === 'number'
        ? `今年新粉絲 +${added.toLocaleString()}`
        : '';
    }
  }

  /**
   * 執行所有動畫
   */
  async animateAll() {
    // 1. 區塊淡入動畫
    await this.animateItems();

    // 2. 數字、長條圖、熱力圖動畫
    this.animateContent();
  }

  /**
   * 數字跳動、每週長條圖、熱力圖動畫（render 與 update 共用）
   */
  animateContent() {
    // 淡入期間若已經 update()，render() 的後續動畫會晚到，先清掉避免兩組計時器並存
    this.clearAnimations();
    this.animateNumbers();
    this.animateWeeklyBars();
    this.animateHeatmap();
  }

  /**
   * 區塊淡入動畫
   */
  async animateItems() {
    const items = document.querySelectorAll('.animate-item');
    for (let i = 0; i < items.length; i++) {
      await this.delay(100);
      items[i].classList.add('visible');
    }
  }

  /**
   * 數字跳動動畫
   */
  animateNumbers() {
    const numberElements = document.querySelectorAll('[data-target]');

    numberElements.forEach(el => {
      const target = parseInt(el.dataset.target);
      if (isNaN(target)) return;

      const duration = 1500;
      const steps = 60;
      const increment = target / steps;
      let current = 0;
      let step = 0;

      const timer = setInterval(() => {
        step++;
        current = Math.min(Math.round(increment * step), target);
        el.textContent = current.toLocaleString();

        if (step >= steps) {
          clearInterval(timer);
          this.intervals.delete(timer);
          el.textContent = target.toLocaleString();
        }
      }, duration / steps);
      this.intervals.add(timer);
    });
  }

  /**
   * 每週長條圖動畫
   */
  animateWeeklyBars() {
    const bars = document.querySelectorAll('.weekly-bar');
    bars.forEach((bar, i) => {
      const timer = setTimeout(() => {
        this.timeouts.delete(timer);
        bar.classList.add('animate');
      }, i * 100);
      this.timeouts.add(timer);
    });
  }

  /**
   * 熱力圖動畫
   */
  animateHeatmap() {
    const cells = document.querySelectorAll('.heatmap-cell:not(.empty)');
    cells.forEach((cell, i) => {
      const timer = setTimeout(() => {
        this.timeouts.delete(timer);
        cell.classList.add('animate');
      }, i * 2);
      this.timeouts.add(timer);
    });
  }

  /**
   * 延遲函數
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 初始化熱力圖 tooltip
   */
  initHeatmapTooltip() {
    const tooltip = document.createElement('div');
    tooltip.className = 'heatmap-tooltip';
    document.body.appendChild(tooltip);
    this.heatmapTooltip = tooltip;
  }

  /**
   * 格式化日期為 M/D 格式
   */
  formatDateForTooltip(dateStr) {
    const [year, month, day] = dateStr.split('-');
    return `${parseInt(month)}/${parseInt(day)}`;
  }

  /**
   * 顯示熱力圖 tooltip
   */
  showHeatmapTooltip(cell) {
    const tooltip = this.heatmapTooltip;
    const dateStr = cell.dataset.date;
    const count = parseInt(cell.dataset.count) || 0;

    if (!dateStr) return;

    const formattedDate = this.formatDateForTooltip(dateStr);
    tooltip.textContent = `${formattedDate} 發布 ${count} 則貼文`;

    const cellRect = cell.getBoundingClientRect();
    const left = cellRect.left + cellRect.width / 2;

    const spaceAbove = cellRect.top;
    const tooltipHeight = 36;
    const arrowHeight = 12;
    const margin = 4;

    let top;
    tooltip.classList.remove('arrow-bottom', 'arrow-top');

    if (spaceAbove > tooltipHeight + arrowHeight + margin) {
      top = cellRect.top - tooltipHeight - arrowHeight - margin;
      tooltip.classList.add('arrow-bottom');
    } else {
      top = cellRect.bottom + arrowHeight + margin;
      tooltip.classList.add('arrow-top');
    }

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.classList.add('visible');
  }

  /**
   * 隱藏熱力圖 tooltip
   */
  hideHeatmapTooltip() {
    if (this.heatmapTooltip) {
      this.heatmapTooltip.classList.remove('visible');
    }
  }

  /**
   * 綁定熱力圖 tooltip 事件
   */
  bindHeatmapTooltipEvents() {
    const heatmap = document.getElementById('heatmap');
    if (!heatmap) return;

    heatmap.addEventListener('mouseenter', (e) => {
      if (e.target.classList.contains('heatmap-cell') &&
          !e.target.classList.contains('empty')) {
        this.showHeatmapTooltip(e.target);
      }
    }, true);

    heatmap.addEventListener('mouseleave', (e) => {
      if (e.target.classList.contains('heatmap-cell')) {
        this.hideHeatmapTooltip();
      }
    }, true);
  }

  /**
   * 初始化 Weekly tooltip
   */
  initWeeklyTooltip() {
    const tooltip = document.createElement('div');
    tooltip.className = 'weekly-tooltip';
    document.body.appendChild(tooltip);
    this.weeklyTooltip = tooltip;
  }

  /**
   * 顯示 Weekly tooltip
   */
  showWeeklyTooltip(bar) {
    const tooltip = this.weeklyTooltip;
    if (!tooltip) return;

    const dayName = bar.dataset.dayName;
    const count = parseInt(bar.dataset.count) || 0;
    tooltip.textContent = `${dayName} ${count.toLocaleString()} 篇`;

    const barRect = bar.getBoundingClientRect();
    const left = barRect.left + barRect.width / 2;
    const top = barRect.top - 36 - 12 - 4;

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.classList.add('visible');
  }

  /**
   * 隱藏 Weekly tooltip
   */
  hideWeeklyTooltip() {
    if (this.weeklyTooltip) {
      this.weeklyTooltip.classList.remove('visible');
    }
  }

  /**
   * 綁定 Weekly tooltip 事件
   */
  bindWeeklyTooltipEvents() {
    const container = document.getElementById('weekly-chart');
    if (!container) return;

    container.addEventListener('mouseenter', (e) => {
      if (e.target.classList.contains('weekly-bar')) {
        this.showWeeklyTooltip(e.target);
      }
    }, true);

    container.addEventListener('mouseleave', (e) => {
      if (e.target.classList.contains('weekly-bar')) {
        this.hideWeeklyTooltip();
      }
    }, true);
  }
}
