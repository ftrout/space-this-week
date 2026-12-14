// The picture of the day: NASA's feed -> safe words, links and addresses,
// the refresh job, and the API route. Recorded feed only, never the network.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APOD_GALLERY_DAYS,
  apodHeadline,
  apodImageUrl,
  galleryWeek,
  leadSentences,
  richToText,
} from '../../src/shared/apod.ts';
import {
  ApodEnvelopeSchema,
  KV_KEYS,
  type ApiResponse,
  type ApodData,
  type SummaryData,
} from '../../src/shared/types.ts';
import { runScheduled } from '../../src/worker/jobs.ts';
import { clearMemo } from '../../src/worker/kv.ts';
import {
  decodeEntities,
  dropTeaser,
  apodDate,
  htmlToRichText,
  normalizeApodFeed,
} from '../../src/worker/sources/apod-feed.ts';
import { UpstreamShapeError } from '../../src/worker/sources/errors.ts';
import { CRON, fakeDeps, fakeEnv, get, NASA_SCIENCE } from './fake-worker.ts';
import { fixtureApod, fixtureText, SPACE_NOW } from './fixtures.ts';

const xml = fixtureText('apod/feed.xml');
const FEED = `${NASA_SCIENCE}/feed/apod-basic/`;
const APOD_SLOT = Date.parse('2026-12-12T18:30:00Z');

/** A feed with the same wrapper as the recording and the items given. */
const feedOf = (...items: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8" ?>\n<rss version="2.0"><channel><title>APOD Basic</title>` +
  items.map((item) => `<item>${item}</item>`).join('') +
  `</channel></rss>`;
const recordedItems = xml
  .split('<item>')
  .slice(1)
  .map((part) => part.split('</item>')[0]!);
const item = (over: Record<string, string> = {}, page = ''): string => {
  const fields: Record<string, string> = {
    title: 'A Test Sky',
    link: 'https://science.nasa.gov/image-article/apod-2026-december-12-a-test-sky/',
    pubDate: 'Sat, 12 Dec 2026 05:05:00 +0000',
    'apod:hdurl': 'https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/x.jpg',
    'apod:credit': 'Someone',
    'apod:alt': 'Stars.',
    'apod:explanation': '<![CDATA[<strong>Explanation:</strong> Stars are far away.]]>',
    ...over,
  };
  return (
    Object.entries(fields)
      .map(([name, value]) => `<${name}>${value}</${name}>`)
      .join('') + `<content:encoded><![CDATA[${page}]]></content:encoded>`
  );
};

beforeEach(() => {
  clearMemo();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the recorded feed', () => {
  const data = fixtureApod();

  it('gives one entry a day for 30 days, newest first', () => {
    expect(data.entries).toHaveLength(30);
    expect(data.entries[0]!.date).toBe('2026-12-12');
    expect(data.entries.at(-1)!.date).toBe('2026-11-13');
    const dates = data.entries.map((e) => e.date);
    expect(new Set(dates).size).toBe(30);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it('takes the day from the publication time, which matches the day NASA prints', () => {
    const months =
      'January February March April May June July August September October November December';
    recordedItems.forEach((raw, i) => {
      const [year, month, day] = data.entries[i]!.date.split('-').map(Number);
      const printed = `${year} ${months.split(' ')[month! - 1]} ${day}<br>`;
      expect(raw, data.entries[i]!.date).toContain(printed);
    });
  });

  it('reads the newest entry in full', () => {
    const latest = data.entries[0]!;
    expect(latest).toMatchObject({
      title: "Phaethon's Brood",
      publishedAt: '2026-12-12T05:05:00.000Z',
      pageUrl: 'https://science.nasa.gov/image-article/apod-2026-december-12-phaethons-brood/',
      imageUrl:
        'https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/december/MSato_Phaethon-and-Geminids-v1.jpg',
      media: 'picture',
      videoUrl: null,
      alt: 'A field of stars is in the background of the image, with a short bright streak from an asteroid and two meteors in the foreground.',
    });
    // The photographer's e-mail link is dropped; the society's web link is kept.
    expect(latest.credit).toEqual([
      { text: 'Mikiya Sato (' },
      { text: 'Nippon Meteor Society', href: 'http://www.nms.gr.jp/en/' },
      { text: ')' },
    ]);
    expect(latest.explanation[0]).toEqual({ text: 'Based on its well-measured orbit, ' });
    expect(latest.explanation[1]).toEqual({
      text: '3200 Phaethon',
      href: 'https://en.wikipedia.org/wiki/3200_Phaethon',
    });
    expect(richToText(latest.explanation)).toMatch(
      /^Based on its well-measured orbit, 3200 Phaethon/,
    );
  });

  it('knows the video days and where NASA keeps each video', () => {
    const videos = data.entries.filter((e) => e.media === 'video');
    expect(videos.map((e) => e.date)).toEqual(['2026-12-09', '2026-12-06', '2026-11-25']);
    for (const v of videos) {
      expect(v.videoUrl).toMatch(/^https:\/\/assets\.science\.nasa\.gov\/content\/dam\/.+\.mp4$/);
      // The picture address is a still frame, so there is always something to show.
      expect(v.imageUrl).toMatch(/\.(jpg|png)$/);
    }
    expect(data.entries.filter((e) => e.media === 'video-elsewhere')).toEqual([]);
    expect(
      data.entries.filter((e) => e.media === 'picture').every((e) => e.videoUrl === null),
    ).toBe(true);
  });

  it('keeps words and web links and nothing else', () => {
    for (const e of data.entries) {
      const texts = [
        e.title,
        e.alt,
        ...e.credit.map((r) => r.text),
        ...e.explanation.map((r) => r.text),
      ];
      for (const text of texts) {
        expect(text, e.date).not.toMatch(/<[a-z/!]|&(amp|lt|gt|quot|#\d+);|\]\]>/i);
        expect(text, e.date).not.toMatch(/\s{2,}|[\n\t]/);
      }
      for (const run of [...e.credit, ...e.explanation]) {
        if (run.href !== undefined) expect(run.href, e.date).toMatch(/^https?:\/\/\S+$/);
      }
      expect(richToText(e.explanation), e.date).not.toMatch(/^Explanation:/);
      expect(richToText(e.explanation).length, e.date).toBeGreaterThan(500);
      expect(richToText(e.credit), e.date).not.toMatch(/@|\[at\]|mailto/i);
      expect(e.title).toBe(e.title.trim());
    }
  });

  it('builds the smaller picture address the same way NASA’s own page does', () => {
    // The feed's HTML shows each picture through NASA's resizer; ours must be that address.
    const shown = new Set([...xml.matchAll(/<IMG SRC="([^"]+)"/g)].map((m) => m[1]!));
    expect(shown.size).toBe(27);
    const derived = data.entries
      .filter((e) => e.media === 'picture')
      .map((e) => apodImageUrl(e.imageUrl, 400));
    expect(derived).toHaveLength(27);
    for (const url of derived) {
      expect(shown.has(url.split('?')[0]!), url).toBe(true);
      expect(url).toMatch(/\?w=400&h=400&fit=clip$/);
    }
    expect(apodImageUrl(data.entries[0]!.imageUrl, 1024)).toBe(
      'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/december/MSato_Phaethon-and-Geminids-v1.jpg?w=1024&h=1024&fit=clip',
    );
    // Anything that is not on that server is left alone.
    expect(apodImageUrl('https://example.org/a.jpg', 400)).toBe('https://example.org/a.jpg');
  });

  it('stays small enough for a phone and a 10 ms refresh', () => {
    expect(JSON.stringify(data).length).toBeLessThan(120_000);
  });
});

describe('a feed that is wrong', () => {
  it.each([
    ['an error page', '<html><body>upstream connect error</body></html>'],
    ['JSON', '{"error":{"code":"OVER_RATE_LIMIT"}}'],
    ['nothing', ''],
    ['not text', { rss: true }],
    ['a feed with no items', feedOf()],
    ['items with no fields', feedOf('<title>Only a title</title>', '<link>x</link>')],
  ])('refuses %s', (_name, body) => {
    expect(() => normalizeApodFeed(body)).toThrow(UpstreamShapeError);
  });

  it('skips one unreadable day and keeps the rest', () => {
    const broken = xml.replace(/<apod:hdurl>[^<]+<\/apod:hdurl>/, '<apod:hdurl></apod:hdurl>');
    const data = normalizeApodFeed(broken);
    expect(data.entries).toHaveLength(29);
    expect(data.entries[0]!.date).toBe('2026-12-11');
  });

  it('refuses the whole feed when more than a tenth of it is unreadable', () => {
    const broken = xml.replaceAll(/<pubDate>(Sat|Sun)[^<]+<\/pubDate>/g, '<pubDate>soon</pubDate>');
    expect(() => normalizeApodFeed(broken)).toThrow(/of 30 items were unreadable/);
  });

  it('never keeps a picture or a video from anywhere but NASA’s image server', () => {
    const elsewhere = [
      'https://example.org/content/dam/a.jpg',
      'http://assets.science.nasa.gov/content/dam/a.jpg',
      'https://assets.science.nasa.gov.example.org/content/dam/a.jpg',
      'https://assets.science.nasa.gov/content/dam/a.jpg?next=https://example.org',
      'https://assets.science.nasa.gov/content/dam/a.svg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
    ];
    for (const hdurl of elsewhere) {
      const feed = feedOf(
        item(),
        item({ 'apod:hdurl': hdurl, pubDate: 'Fri, 11 Dec 2026 05:05:00 +0000' }),
      );
      // One bad item of two is more than a tenth: nothing is accepted.
      expect(() => normalizeApodFeed(feed), hdurl).toThrow(UpstreamShapeError);
    }
    const offSiteVideo = normalizeApodFeed(
      feedOf(
        item(
          {},
          '<video controls><source src="https://example.org/a.mp4" type="video/mp4"></video>',
        ),
      ),
    );
    expect(offSiteVideo.entries[0]).toMatchObject({ media: 'video-elsewhere', videoUrl: null });
    const embedded = normalizeApodFeed(
      feedOf(item({}, '<iframe src="https://www.youtube.com/embed/abc"></iframe>')),
    );
    expect(embedded.entries[0]).toMatchObject({ media: 'video-elsewhere', videoUrl: null });
    const page = normalizeApodFeed(
      feedOf(
        item({ link: 'https://example.org/apod' }),
        item(),
        item(),
        item(),
        item(),
        item(),
        item(),
        item(),
        item(),
        item(),
        item(),
      ).replace('</channel>', '</channel>'),
    );
    // The item that points away from NASA's site is dropped; the ten good ones share a day.
    expect(page.entries).toHaveLength(1);
    expect(page.entries[0]!.pageUrl).toMatch(/^https:\/\/science\.nasa\.gov\//);
  });

  it('turns hostile markup into plain words', () => {
    const data = normalizeApodFeed(
      feedOf(
        item({
          title: 'Stars &lt;script&gt;alert(1)&lt;/script&gt; &#038; Dust',
          'apod:credit':
            '<![CDATA[<a href="javascript:alert(1)">Eve</a> <img src=x onerror=alert(1)> <a href="mailto:a@b.c">Mal</a> <a href=\'https://example.org/"onmouseover="x\'>Quote</a> <a href="//example.org">Relative</a> <a href="https://example.org/ok">Good</a>]]>',
          'apod:explanation':
            '<![CDATA[<strong>Explanation:</strong> <script>alert(1)</script> One<br>two<p>three &amp; four <a href="HTTPS://Example.org/Path?a=1&amp;b=2">five</a>.]]>',
        }),
      ),
    );
    const e = data.entries[0]!;
    // Decoded once: the angle brackets are text now, and the page writes text as text.
    expect(e.title).toBe('Stars <script>alert(1)</script> & Dust');
    expect(e.credit).toEqual([
      { text: 'Eve Mal Quote Relative ' },
      { text: 'Good', href: 'https://example.org/ok' },
    ]);
    expect(e.explanation).toEqual([
      { text: 'alert(1) One two three & four ' },
      { text: 'five', href: 'https://example.org/Path?a=1&b=2' },
      { text: '.' },
    ]);
  });

  it('keeps the entry nearer the top when a day appears twice', () => {
    const data = normalizeApodFeed(feedOf(item({ title: 'First' }), item({ title: 'Second' })));
    expect(data.entries.map((e) => e.title)).toEqual(['First']);
  });
});

describe('apodDate', () => {
  const page = 'https://science.nasa.gov/image-article/apod-2026-december-12-phaethons-brood/';
  it('takes NASA\u2019s day from the page address, not the time it was posted', () => {
    // Posted late on the 12th in New York: already the 13th in UTC.
    expect(apodDate(page, new Date('2026-12-13T02:30:00Z'))).toBe('2026-12-12');
    expect(apodDate(page.replace('december-12', 'march-1'), new Date())).toBe('2026-03-01');
  });
  it('falls back to the posting time when the address names no real day', () => {
    const posted = new Date('2026-12-12T05:05:00Z');
    expect(apodDate('https://science.nasa.gov/apod/', posted)).toBe('2026-12-12');
    expect(apodDate(page.replace('december-12', 'february-30'), posted)).toBe('2026-12-12');
    expect(apodDate(page.replace('december', 'smarch'), posted)).toBe('2026-12-12');
  });
});

describe('the "Tomorrow\u2019s picture" teaser', () => {
  it('is cut from every recorded explanation', () => {
    expect(xml.match(/Tomorrow(&#039;|')s (picture|image)|Tomorrow: /gi)!.length).toBeGreaterThan(
      29,
    );
    const texts = fixtureApod().entries.map((e) => richToText(e.explanation));
    for (const text of texts) expect(text).not.toMatch(/Tomorrow(['\u2019]s \w+)?\s*:/i);
    // One day ends on a link ("Watch: Geminid Meteor Shower"); the rest end a sentence.
    expect(texts.filter((text) => /[.!?)\u201d"]$/.test(text))).toHaveLength(29);
    expect(texts[0]).toMatch(/Watch: Geminid Meteor Shower$/);
  });

  it('keeps links and words before it, and leaves other text alone', () => {
    expect(
      dropTeaser([
        { text: 'See the ' },
        { text: 'Moon', href: 'https://a.test/' },
        { text: '. Tomorrow\u2019s picture: ' },
        { text: 'open space', href: 'https://b.test/' },
      ]),
    ).toEqual([{ text: 'See the ' }, { text: 'Moon', href: 'https://a.test/' }, { text: '.' }]);
    expect(dropTeaser([{ text: 'Stars. Tomorrow: Gaia planets' }])).toEqual([{ text: 'Stars.' }]);
    const plain = [
      {
        text: 'Tomorrow never knows. Tomorrow: the word appears early, then much more is said about the sky, far more than a teaser would ever hold, so nothing is cut here at all. The end.',
      },
    ];
    expect(dropTeaser(plain)).toEqual(plain);
    expect(dropTeaser([{ text: 'No teaser here.' }])).toEqual([{ text: 'No teaser here.' }]);
  });
});

describe('text helpers', () => {
  it('decodes the entities the feed uses, and leaves unknown ones alone', () => {
    expect(
      decodeEntities('Phaethon&#039;s &#038; &amp; &lt;b&gt; &#8211; &#8217; &quot;x&quot;'),
    ).toBe('Phaethon\'s & & <b> – ’ "x"');
    expect(decodeEntities('&#x27;&nbsp;&deg;&bogus;&#0;&#xD800;')).toBe("' °&bogus;");
  });

  it('merges neighbouring words and tidies spaces', () => {
    expect(htmlToRichText('  <em>A</em>  <b>B</b>\n C  ')).toEqual([{ text: 'A B C' }]);
    expect(
      htmlToRichText('<a href="https://a.test/">x</a><a href="https://a.test/">y</a>'),
    ).toEqual([{ text: 'xy', href: 'https://a.test/' }]);
    expect(htmlToRichText('<p></p> <br>')).toEqual([]);
    // As NASA sends credits: no space just inside the brackets, links kept.
    expect(
      htmlToRichText(
        '<a href="https://a.test/">Mikiya Sato</a> ( <a href="https://b.test/">NMS</a> )',
      ),
    ).toEqual([
      { text: 'Mikiya Sato', href: 'https://a.test/' },
      { text: ' (' },
      { text: 'NMS', href: 'https://b.test/' },
      { text: ')' },
    ]);
    expect(htmlToRichText('a [ b ] c')).toEqual([{ text: 'a [b] c' }]);
  });

  it('takes whole opening sentences, about a tweet long', () => {
    const texts = fixtureApod().entries.map((e) => richToText(e.explanation));
    for (const text of texts) {
      const lead = leadSentences(text);
      expect(text.startsWith(lead.replace(/…$/, ''))).toBe(true);
      expect(lead.length).toBeGreaterThan(20);
      expect(lead.length).toBeLessThanOrEqual(330);
      expect(lead).toMatch(/[.?!…]$/);
    }
    expect(leadSentences(texts[6]!)).toBe('What does the solar wind sound like?');
    expect(leadSentences('Seen by Dr. A. Smith in 1995. It was bright. '.repeat(1))).toBe(
      'Seen by Dr. A. Smith in 1995. It was bright.',
    );
    expect(leadSentences(`${'word '.repeat(100)}end.`, 50)).toMatch(/^(word ){9}word…$/);
    expect(leadSentences('')).toBe('');
  });
});

describe('headline', () => {
  const data = fixtureApod();

  it('names the newest picture and counts the week', () => {
    expect(galleryWeek(data)).toHaveLength(APOD_GALLERY_DAYS);
    expect(apodHeadline(data)).toBe(
      "NASA’s latest astronomy picture is “Phaethon's Brood”. The past 7 days brought 5 pictures and 2 videos.",
    );
  });

  it('covers a video on top, a week without videos, and a single day', () => {
    const from = (start: number, n: number): ApodData => ({
      entries: data.entries.slice(start, start + n),
    });
    expect(apodHeadline(from(3, 4))).toBe(
      'NASA’s latest astronomy picture of the day is a video, “Gaia Discovers Thousands of Potential Exoplanets”. The past 4 days brought 2 pictures and 2 videos.',
    );
    expect(apodHeadline(from(7, 7))).toBe(
      "NASA’s latest astronomy picture is “MESSENGER's First Day”. The past 7 days brought 7 pictures, one each day.",
    );
    expect(apodHeadline(from(0, 1))).toBe("NASA’s latest astronomy picture is “Phaethon's Brood”.");
    expect(apodHeadline({ entries: [] })).toBe('');
  });
});

describe('picture feed refresh', () => {
  const summaryIn = (store: Map<string, string>) =>
    JSON.parse(store.get(KV_KEYS.summary)!) as SummaryData;

  it('fetches the feed in its slot, stores a valid envelope and the headline', async () => {
    const { env, store, ops } = fakeEnv();
    const { deps, calls } = fakeDeps({ [FEED]: { body: xml } }, SPACE_NOW);
    expect(await runScheduled(env, deps, APOD_SLOT, CRON)).toEqual({
      job: 'apod',
      ok: true,
      detail: '30 days, newest 2026-12-12',
    });
    expect(calls).toEqual([FEED]);
    expect(ops.put).toBe(2);

    const envelope = ApodEnvelopeSchema.parse(JSON.parse(store.get(KV_KEYS.apod)!));
    expect(envelope.fetchedAt).toBe(SPACE_NOW);
    expect(envelope.staleAfter).toBe('2026-12-13T00:10:00.000Z'); // 2 x 2 h + 30 min later
    expect(envelope.source).toEqual([
      {
        name: 'Astronomy Picture of the Day',
        url: 'https://science.nasa.gov/apod/',
        credit:
          'NASA and Michigan Technological University; each picture belongs to its credited author',
      },
    ]);
    expect(envelope.data).toEqual(fixtureApod());
    expect(summaryIn(store).apod).toEqual({
      headline: apodHeadline(fixtureApod()),
      fetchedAt: SPACE_NOW,
      staleAfter: '2026-12-13T00:10:00.000Z',
    });
  });

  it('is served by /api/apod, which only reads the cache', async () => {
    const { env } = fakeEnv();
    const empty = await get<ApiResponse<ApodData>>(env, '/api/apod');
    expect(empty.body).toEqual({ ok: false, reason: 'no-data-yet' });
    expect(empty.res.headers.get('cache-control')).toBe('no-store');

    await runScheduled(env, fakeDeps({ [FEED]: { body: xml } }, SPACE_NOW).deps, APOD_SLOT, CRON);
    clearMemo();
    const full = await get<ApiResponse<ApodData>>(env, '/api/apod');
    expect(full.res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(full.body.ok && full.body.payload.data.entries).toHaveLength(30);
  });

  it.each([
    ['NASA answers 503', { status: 503, body: 'upstream connect error' }],
    ['the connection fails', new Error('Network connection lost.')],
    ['an error page arrives with status 200', { body: '<html>Service unavailable</html>' }],
    ['the feed is empty', { body: feedOf() }],
  ])('leaves the cache untouched when %s', async (_name, reply) => {
    const { env, store, ops } = fakeEnv();
    await runScheduled(env, fakeDeps({ [FEED]: { body: xml } }, SPACE_NOW).deps, APOD_SLOT, CRON);
    const before = { apod: store.get(KV_KEYS.apod), summary: store.get(KV_KEYS.summary) };
    const puts = ops.put;

    const later = '2026-12-12T20:30:00.000Z';
    const result = await runScheduled(
      env,
      fakeDeps({ [FEED]: reply }, later).deps,
      APOD_SLOT + 7_200_000,
      CRON,
    );
    expect(result).toMatchObject({ job: 'apod', ok: false });
    expect(ops.put).toBe(puts);
    expect(store.get(KV_KEYS.apod)).toBe(before.apod);
    expect(store.get(KV_KEYS.summary)).toBe(before.summary);
  });

  it('keeps the other features’ headlines when it writes its own', async () => {
    const { env, store } = fakeEnv();
    store.set(
      KV_KEYS.summary,
      JSON.stringify({
        asteroids: { headline: 'kept', fetchedAt: SPACE_NOW, staleAfter: SPACE_NOW },
      }),
    );
    await runScheduled(env, fakeDeps({ [FEED]: { body: xml } }, SPACE_NOW).deps, APOD_SLOT, CRON);
    expect(summaryIn(store).asteroids?.headline).toBe('kept');
    expect(summaryIn(store).apod?.headline).toContain('Phaethon');
  });
});
