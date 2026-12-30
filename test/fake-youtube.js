// Stands in for YouTube during tests, so they need no key or internet.
const made = new Map();
global.fetch = async url => {
  const u = new URL(url), q = (u.searchParams.get('q') || '').replace(' karaoke', '');
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  if (u.searchParams.get('key') === 'broken') return reply({ error: { message: 'API key not valid' } }, 400);
  if (u.pathname === '/oembed' && u.searchParams.get('url').endsWith('ggggggggggg')) return reply({}, 401); // not allowed outside YouTube
  if (u.pathname.endsWith('/search')) {
    const id = (q.replace(/\W/g, '') + 'aaaaaaaaaaa').slice(0, 11);
    made.set(id, `Rock &amp; Roll ${q}`);
    return reply({ items: [{ id: { videoId: id }, snippet: { title: made.get(id), channelTitle: 'Tester' } }] });
  }
  if (u.pathname.endsWith('/videos')) return reply({ items: u.searchParams.get('id').split(',').filter(id => id !== 'ggggggggggg').map(id => (
    { id, status: { embeddable: true }, snippet: { title: made.get(id) || 'Video ' + id, channelTitle: 'Tester' }, contentDetails: { duration: 'PT1H4M5S' } })) });
  if (u.pathname === '/oembed') return reply({ title: 'Linked ' + new URL(u.searchParams.get('url')).searchParams.get('v'), author_name: 'Tester' });
  throw new Error('Tests should never ask for ' + url);
};
// Lets a test jump ahead in time: CLOCK names a file holding how many milliseconds to add.
if (process.env.CLOCK) {
  const Real = Date, now = () => Real.now() + Number(require('fs').readFileSync(process.env.CLOCK, 'utf8'));
  global.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } };
}
