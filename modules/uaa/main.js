// UAA视频（uaa）站源模块
// 接口: api.25jan241318.online（apiEndpointList isEnabled=true 的域名）/console/app/login 取 token

const API_BASES = [
  "https://api.25jan241318.online",
  "https://api.march24168.online",
  "https://api.25fb24168.online",
  "https://api.t26jiu1603.com",
  "https://api.t269yue1604.com",
];

const LOGIN_NAME = "396312151@qq.com";
const LOGIN_PASSWORD = "43884041";
const UA = "Dart/3.6 (dart:io)";
const REFERER = "https://www.uaa.com/";
const SOURCE_NAME = "UAA视频";
const PAGE_SIZE = 20;
const TOKEN_KEY = "uaa-auth-v1";
const TOKEN_TTL_MS = 2 * 3600 * 1000;

const categories = [
  { id: "all", name: "全部" },
  { id: "rank1", name: "排行榜1" },
  { id: "rank2", name: "排行榜2" },
  { id: "rank3", name: "排行榜3" },
];

function trim(value) {
  return String(value == null ? "" : value).trim();
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value) {
  return value == null ? "" : String(value).trim();
}

function validCategory(category) {
  if (category === "") return true;
  var value = String(category);
  if (value.length > 16 || /[|/\\\x00\r\n]/.test(value)) return false;
  for (var i = 0; i < categories.length; i++) {
    if (categories[i].id === value) return true;
  }
  return false;
}

function encodeParams(params) {
  var parts = [];
  for (var key in params) {
    if (Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined) {
      parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key])));
    }
  }
  return parts.join("&");
}

function login() {
  var lastErr = "";
  var query = encodeParams({ loginName: LOGIN_NAME, password: LOGIN_PASSWORD, platform: "app" });
  for (var i = 0; i < API_BASES.length; i++) {
    var base = API_BASES[i];
    try {
      var response = host.fetch({
        url: base + "/console/app/login?" + query,
        method: "POST",
        headers: { "User-Agent": UA, Referer: REFERER },
        body: "",
        timeoutMs: 12000,
        limit: 1 << 20,
        anyStatus: true,
      });
      if (response.status === 200) {
        var payload = JSON.parse(response.body);
        if (payload && payload.result === "success" && payload.model && payload.model.token) {
          var auth = { base: base, token: String(payload.model.token) };
          host.cacheSet(TOKEN_KEY, JSON.stringify(auth), TOKEN_TTL_MS);
          return auth;
        }
        lastErr = text(payload && payload.msg) || "登录失败";
      }
    } catch (error) {
      lastErr = String(error);
    }
  }
  throw new Error("UAA登录失败：" + lastErr);
}

function auth() {
  try {
    var cached = host.cacheGet(TOKEN_KEY);
    if (cached) {
      var parsed = JSON.parse(cached);
      if (isRecord(parsed) && parsed.token && parsed.base) return parsed;
    }
  } catch (error) {}
  return login();
}

function api(path, params) {
  var lastErr = "";
  var a = auth();
  for (var pass = 0; pass < 2; pass++) {
    var bases = [a.base];
    for (var i = 0; i < API_BASES.length; i++) {
      if (API_BASES[i] !== a.base) bases.push(API_BASES[i]);
    }
    for (var b = 0; b < bases.length; b++) {
      var url = bases[b] + path + "?" + encodeParams(params || {});
      try {
        var response = host.fetch({
          url: url,
          method: "GET",
          headers: { "User-Agent": UA, Referer: REFERER, token: a.token },
          timeoutMs: 15000,
          limit: 4 << 20,
          anyStatus: true,
        });
        if (response.status !== 200) {
          lastErr = "HTTP " + response.status;
          continue;
        }
        var payload = JSON.parse(response.body);
        if (payload && payload.result === "success") return payload.model;
        lastErr = text(payload && payload.msg) || "请求失败";
        if (lastErr.indexOf("请登录") >= 0) break;
      } catch (error) {
        lastErr = String(error);
      }
    }
    if (pass === 0 && lastErr.indexOf("请登录") >= 0) {
      host.cacheSet(TOKEN_KEY, "", 1);
      a = login();
      continue;
    }
    break;
  }
  throw new Error("UAA请求失败：" + lastErr);
}

function splitTags(value) {
  var out = [];
  var raw = text(value);
  if (!raw) return out;
  var parts = raw.split(/[,，]/);
  for (var i = 0; i < parts.length; i++) {
    var tag = trim(parts[i]);
    if (tag !== "" && Array.from(tag).length <= 48 && out.length < 24 && out.indexOf(tag) === -1) out.push(tag);
  }
  return out;
}

function coverText(row) {
  var cover = text(row && row.coverUrl);
  if (cover === "" && isRecord(row)) cover = text(row.cover);
  if (cover === "") return "";
  if (cover.indexOf("//") === 0) cover = "https:" + cover;
  if (cover.indexOf("http") !== 0) cover = "https://cdn.uameta.ai/file/bucket-media" + (cover.charAt(0) === "/" ? "" : "/") + cover;
  return cover;
}

function mapItem(row) {
  if (!isRecord(row)) return null;
  var id = text(row.videoId != null && row.videoId !== "" ? row.videoId : row.id);
  if (!/^\d{1,20}$/.test(id)) return null;
  var title = text(row.title);
  if (title === "") return null;
  var tags = splitTags(row.tags);
  if (tags.length === 0 && text(row.categories || row.category) !== "") tags = splitTags(text(row.categories || row.category));
  return {
    id: host.dramaId(id),
    source: host.source,
    sourceId: id,
    title: title,
    name: title,
    cover: coverText(row),
    coverUrl: coverText(row),
    desc: text(row.description || row.brief),
    intro: text(row.description || row.brief),
    categoryName: text(row.categories || row.category),
    channelName: SOURCE_NAME,
    tags: tags,
    remark: text(row.viewCountFormat || row.durationFormat),
    onlineDate: text(row.onlineTimeFormat || row.updateTimeFormat),
    totalEpisode: Number(row.chapterCount || 0) > 0 ? Number(row.chapterCount) : 1,
    episodeCount: Number(row.chapterCount || 0) > 0 ? Number(row.chapterCount) : 1,
  };
}

function mapItems(rows) {
  var items = [];
  for (var i = 0; i < rows.length; i++) {
    var item = mapItem(rows[i]);
    if (item !== null) items.push(item);
  }
  return items;
}

function searchResult(model, page) {
  var rows = [];
  if (isRecord(model)) rows = Array.isArray(model.data) ? model.data : [];
  var items = mapItems(rows);
  var hasMore = false;
  if (isRecord(model)) {
    var current = Number(model.currentPage || page || 1);
    var total = Number(model.totalPage || 0);
    hasMore = total > 0 ? current < total : items.length >= PAGE_SIZE;
  }
  return { items: items, hasMore: hasMore };
}

module.exports = {
  validCategory,

  categories() {
    return categories;
  },

  catalogPage(page, category) {
    if (page < 1 || page > 1000000) throw new Error("UAA目录页码无效");
    if (!validCategory(category)) throw new Error("UAA内容分类无效");
    var cat = category || "all";
    if (cat.indexOf("rank") === 0) {
      var type = cat.slice(4) || "1";
      var ranked = api("/video/app/video/rank", { type: type });
      if (page > 1) return { items: [], hasMore: false };
      return { items: mapItems(Array.isArray(ranked) ? ranked : []), hasMore: false };
    }
    var model = api("/video/app/video/search", { keyword: "", page: String(page), size: String(PAGE_SIZE) });
    return searchResult(model, page);
  },

  search(page, query) {
    var keyword = trim(query);
    if (keyword === "" || keyword.length > 256) return { items: [], hasMore: false };
    var model = api("/video/app/video/search", { keyword: keyword, page: String(page || 1), size: String(PAGE_SIZE) });
    return searchResult(model, page || 1);
  },

  detail(sourceId) {
    var id = trim(sourceId);
    if (!/^\d{1,20}$/.test(id)) throw new Error("UAA视频 ID 无效");
    var model = api("/video/app/video/intro", { id: id, viewId: "1", force: "false" });
    if (!isRecord(model)) throw new Error("UAA视频详情格式无效");
    var title = text(model.title);
    if (title === "") throw new Error("UAA视频详情缺少标题");
    var videoUrl = text(model.url);
    if (videoUrl === "") throw new Error("UAA视频未返回播放地址");

    var chapters = [
      {
        id: host.chapterId(id, "0"),
        source: host.source,
        title: "正片",
        currentEpisode: 1,
        videoUrl: videoUrl,
        pageUrl: "https://www.uaa.com/video/" + id,
        referer: REFERER,
      },
    ];

    var tags = splitTags(model.tags);
    var drama = {
      id: host.dramaId(id),
      source: host.source,
      sourceId: id,
      title: title,
      name: title,
      desc: text(model.description || model.brief),
      intro: text(model.description || model.brief),
      cover: coverText(model),
      coverUrl: coverText(model),
      channelName: SOURCE_NAME,
      categoryName: text(model.categories),
      tags: tags,
      onlineDate: text(model.onlineTimeFormat || model.updateTimeFormat),
      totalEpisode: chapters.length,
      episodeCount: chapters.length,
    };
    return { drama: drama, chapters: chapters };
  },

  resolveMedia(task) {
    var dramaId = String(task.dramaId || "");
    var idx = dramaId.indexOf(":");
    var sourceId = idx >= 0 ? dramaId.slice(idx + 1).trim() : "";
    if (sourceId === "" || !/^\d{1,20}$/.test(sourceId)) throw new Error("UAA播放分集信息无效，请刷新详情");
    var chapter = task.chapter || {};
    var videoUrl = text(chapter.videoUrl);
    if (videoUrl.indexOf("http") !== 0) throw new Error("UAA播放地址无效，请刷新详情");
    return host.prepareWebMedia({ url: videoUrl, referer: REFERER }, SOURCE_NAME);
  },
};
