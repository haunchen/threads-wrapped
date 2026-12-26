/**
 * parser.js - JSON 資料解析器
 * 處理 Meta 匯出的 Threads 資料（新舊兩種結構）
 */

export const THREADS_NOT_FOUND_MESSAGE = '找不到 Threads 資料，請確認上傳的是 Meta 匯出的 Threads 資料 ZIP';

// 修復 Instagram JSON 的編碼問題（Latin1 編碼的 UTF-8）
function fixEncoding(str) {
  if (!str) return '';
  try {
    // Instagram 將 UTF-8 以 Latin1 編碼存儲
    const bytes = new Uint8Array([...str].map(c => c.charCodeAt(0)));
    return new TextDecoder('utf-8').decode(bytes);
  } catch (e) {
    return str;
  }
}

// 將 Unix timestamp 轉換為日期字串
function timestampToDate(timestamp) {
  const date = new Date(timestamp * 1000);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 取得 timestamp 的小時
function timestampToHour(timestamp) {
  return new Date(timestamp * 1000).getHours();
}

// 取得 timestamp 的星期幾 (0=週日, 1=週一, ..., 6=週六)
function timestampToWeekday(timestamp) {
  return new Date(timestamp * 1000).getDay();
}

// 在 string_map_data 中取第一個「key 解碼後落在 keys 內且 value 有值」的 value，找不到回傳 null
function findMapValue(stringMapData, keys) {
  if (!stringMapData) return null;
  for (const [key, data] of Object.entries(stringMapData)) {
    if (keys.includes(fixEncoding(key)) && data?.value) {
      return data.value;
    }
  }
  return null;
}

/**
 * 從路徑清單找出 Threads 資料夾路徑（ZIP 與資料夾上傳共用），找不到回傳 null
 * 舊格式看 your_instagram_activity/threads/；2026 格式以 threads_and_replies.json
 * 所在的 threads 資料夾為準（外層可以再包資料夾）。macOS 壓縮附加的 __MACOSX/ 不算
 */
export function findThreadsFolder(paths) {
  const legacy = 'your_instagram_activity/threads/';
  for (const path of paths) {
    if (/(^|\/)__MACOSX\//.test(path)) continue;

    const idx = path.indexOf(legacy);
    if (idx !== -1) {
      return path.substring(0, idx + legacy.length);
    }
    if (path.endsWith('threads/threads_and_replies.json')) {
      return path.slice(0, -'threads_and_replies.json'.length);
    }
  }
  return null;
}

export class Parser {
  constructor() {
    this.files = new Map();
    this.threadsPath = null;
  }

  /**
   * 從檔案列表中找到 threads 資料夾路徑
   */
  findThreadsPath(files) {
    const folder = findThreadsFolder(
      Array.from(files, file => file.webkitRelativePath || file.name)
    );
    if (folder === null) return false;
    this.threadsPath = folder;
    return true;
  }

  /**
   * 讀取並解析所有需要的 JSON 檔案
   */
  async parseFiles(files) {
    // 先找到 threads 路徑
    if (!this.findThreadsPath(files)) {
      throw new Error(THREADS_NOT_FOUND_MESSAGE);
    }

    // 建立檔案名稱到 File 物件的映射
    const fileMap = new Map();
    for (const file of files) {
      const path = file.webkitRelativePath || file.name;
      fileMap.set(path, file);
    }

    // 需要讀取的檔案
    const requiredFiles = [
      'threads_and_replies.json',
      'liked_threads.json',
      'followers.json',
      'following.json'
    ];

    const optionalFiles = [
      'archived_threads.json',
      'personal_information.json'
    ];

    // 讀取所有檔案
    const data = {};

    for (const filename of requiredFiles) {
      const fullPath = this.findFile(fileMap, filename);
      if (!fullPath) {
        throw new Error(`找不到 ${filename}。請確認資料完整。`);
      }
      const file = fileMap.get(fullPath);
      data[filename] = await this.readJsonFile(file);
    }

    for (const filename of optionalFiles) {
      const fullPath = this.findFile(fileMap, filename);
      if (fullPath) {
        const file = fileMap.get(fullPath);
        try {
          data[filename] = await this.readJsonFile(file);
        } catch (e) {
          console.warn(`無法讀取 ${filename}:`, e);
        }
      }
    }

    return this.extractData(data);
  }

  /**
   * 在 fileMap 中尋找檔案，只認 Threads 資料夾正下方的那一份
   */
  findFile(fileMap, filename) {
    const path = this.threadsPath + filename;
    return fileMap.has(path) ? path : null;
  }

  /**
   * 讀取 JSON 檔案
   */
  async readJsonFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const json = JSON.parse(e.target.result);
          resolve(json);
        } catch (err) {
          reject(new Error(`無法解析 ${file.name}: ${err.message}`));
        }
      };
      reader.onerror = () => reject(new Error(`無法讀取 ${file.name}`));
      reader.readAsText(file);
    });
  }

  /**
   * 從原始 JSON 資料提取需要的資訊
   */
  extractData(rawData) {
    const result = {
      posts: [],
      likes: [],
      followers: [],
      following: [],
      username: ''
    };

    // 解析貼文
    const postsData = rawData['threads_and_replies.json'];
    if (postsData?.text_post_app_text_posts) {
      for (const post of postsData.text_post_app_text_posts) {
        if (post.media && post.media.length > 0) {
          const media = post.media[0];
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
        }
      }
    }

    // 解析按讚
    const likesData = rawData['liked_threads.json'];
    if (likesData?.text_post_app_media_likes) {
      for (const like of likesData.text_post_app_media_likes) {
        const username = like.title;
        if (like.string_list_data) {
          for (const item of like.string_list_data) {
            result.likes.push({
              username: username,
              timestamp: item.timestamp
            });
          }
        }
      }
    }

    // 解析追蹤者
    const followersData = rawData['followers.json'];
    if (followersData?.text_post_app_text_post_app_followers) {
      result.followers = followersData.text_post_app_text_post_app_followers.map(f => ({
        name: fixEncoding(f.title),
        username: f.string_list_data?.[0]?.value || '',
        timestamp: f.string_list_data?.[0]?.timestamp || 0
      }));
    }

    // 解析追蹤中
    const followingData = rawData['following.json'];
    if (followingData?.text_post_app_text_post_app_following) {
      result.following = followingData.text_post_app_text_post_app_following.map(f => ({
        name: fixEncoding(f.title),
        username: f.string_list_data?.[0]?.value || '',
        timestamp: f.string_list_data?.[0]?.timestamp || 0
      }));
    }

    result.username = this.extractUsername(rawData);
    return result;
  }

  /**
   * 依序從個人資料檔、archived 作者欄位、資料夾名稱取得使用者名稱
   * 個人資料檔只讀 Username，不讀 Email、電話等其他欄位
   */
  extractUsername(rawData) {
    const profile = rawData['personal_information.json']?.text_post_app_text_post_app_profile?.[0];
    const fromProfile = findMapValue(profile?.string_map_data, ['Username', '用戶名稱']);
    if (fromProfile) return fromProfile;

    const archived = rawData['archived_threads.json']?.text_post_app_text_app_archived_posts?.[0];
    const fromArchived = findMapValue(archived?.string_map_data, ['Author', '作者']);
    if (fromArchived) return fromArchived;

    if (this.threadsPath) {
      const match = this.threadsPath.match(/(?:^|\/)(?:instagram|threads)-([^/]+?)-\d{4}-\d{2}-\d{2}/);
      if (match) return match[1];
    }

    return '';
  }
}
