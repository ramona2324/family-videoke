// Stands in for YouTube during tests, so they need no key or internet.
let searches = 0;
global.fetch = async url => {
  const u = new URL(url), q = u.searchParams.get('q') || '';
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  if (u.pathname.endsWith('/search')) {
    searches++;
    if (q.startsWith('quota')) return reply({ error: { message: 'quota used up' } }, 403);
    return reply({ items: [{ id: { videoId: 'aaaaaaaaaaa' }, snippet: { title: `Rock &amp; Roll ${searches}`, channelTitle: 'Tester' } }] });
  }
  if (u.pathname.endsWith('/videos')) return reply({ items: [{ id: 'aaaaaaaaaaa', contentDetails: { duration: 'PT1H4M5S' } }] });
  if (u.pathname === '/results') {
    const data = { a: [{ videoRenderer: { videoId: 'bbbbbbbbbbb', title: { runs: [{ text: 'From page' }] }, lengthText: { simpleText: '3:00' } } }] };
    return new Response(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`);
  }
  return reply({});
};
