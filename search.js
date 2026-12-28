// Finds karaoke videos. With YOUTUBE_API_KEY set it uses YouTube's official search,
// which allows 100 searches a day by default. Otherwise it reads the normal results page.
const { fail } = require('./room');

const KEY = process.env.YOUTUBE_API_KEY || '';
const KEEP_MS = 24 * 60 * 60 * 1000;
const cache = new Map(); // shared by every house, so popular songs cost one search

const wait = ms => ({ signal: AbortSignal.timeout(ms) });

function clock(iso) { // PT1H2M3S -> 1:02:03
  const m = /^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return '';
  const h = +m[1] || 0, min = +m[2] || 0, s = String(+m[3] || 0).padStart(2, '0');
  return h ? `${h}:${String(min).padStart(2, '0')}:${s}` : `${min}:${s}`;
}
const decode = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': '\'' })[e]);

async function official(query) {
  const get = async (what, params) => {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${what}?` + new URLSearchParams({ ...params, key: KEY }), wait(10000));
    const body = await r.json();
    if (!r.ok) throw new Error('official search: ' + ((body.error || {}).message || r.status));
    return body.items || [];
  };
  const items = (await get('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 25, q: query })).filter(i => i.id && i.id.videoId);
  const lengths = {};
  if (items.length) {
    try {
      for (const v of await get('videos', { part: 'contentDetails', id: items.map(i => i.id.videoId).join(',') })) lengths[v.id] = clock(v.contentDetails.duration);
    } catch (e) { console.log('Song lengths unavailable: ' + e.message); }
  }
  return items.map(i => ({ id: i.id.videoId, title: decode(i.snippet.title), channel: decode(i.snippet.channelTitle), length: lengths[i.id.videoId] || '' }));
}

async function fromPage(query) {
  const res = await fetch('https://www.youtube.com/results?sp=EgIQAQ%3D%3D&search_query=' + encodeURIComponent(query), {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', 'Accept-Language': 'en' },
    ...wait(12000),
  });
  const m = (await res.text()).match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) throw new Error('unexpected YouTube page');
  const found = [];
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    const v = o.videoRenderer;
    if (v && v.videoId && v.lengthText) found.push({
      id: v.videoId,
      title: (v.title.runs || []).map(r => r.text).join(''),
      channel: ((v.ownerText || {}).runs || [{ text: '' }])[0].text,
      length: v.lengthText.simpleText,
    });
    Object.values(o).forEach(walk);
  })(JSON.parse(m[1]));
  // Drop videos whose owners don't allow playing outside YouTube.
  const checked = await Promise.all(found.slice(0, 20).map(async v => {
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + v.id), wait(4000));
      return r.status === 401 || r.status === 403 ? null : v;
    } catch (e) { return v; }
  }));
  return checked.filter(Boolean);
}

// allow() is called only when a new search is really needed; it returns false when a house has used its share.
async function search(q, allow = () => true) {
  const query = (/karaoke|videoke|instrumental|minus one/i.test(q) ? q : q + ' karaoke').toLowerCase();
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.promise;
  if (!allow()) fail('Your house has used its searches for today. You can still pick from the Songbook.');
  const entry = { at: Date.now() };
  // Saving the promise means two phones searching the same song at once share one search.
  entry.promise = (async () => {
    if (KEY) {
      try { return await official(query); }
      catch (e) { console.log(e.message + '. Trying the results page instead.'); }
    }
    return fromPage(query);
  })();
  cache.delete(query); cache.set(query, entry);
  if (cache.size > 1000) cache.delete(cache.keys().next().value);
  try {
    const rows = await entry.promise;
    if (!rows.length) cache.delete(query);
    return rows;
  } catch (e) { cache.delete(query); throw e; }
}

module.exports = { search, official: !!KEY };
