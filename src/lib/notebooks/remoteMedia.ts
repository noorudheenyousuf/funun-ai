/** Server-only: what a YouTube or podcast link points to. */
import { htmlTitle } from './extract';
import { safeFetch, SourceFetchError } from './safeFetch';

async function getJson<T>(url: string): Promise<T> {
  const res = await safeFetch(url, { maxBytes: 8_000_000, accept: 'application/json' });
  return JSON.parse(res.body.toString('utf8')) as T;
}

export async function youtubeInfo(videoId: string): Promise<{ title: string; seconds: number }> {
  let title = '';
  let seconds = 0;
  try {
    const page = (
      await safeFetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, { maxBytes: 8_000_000 })
    ).body.toString('utf8');
    seconds = Number(/"lengthSeconds":"(\d+)"/.exec(page)?.[1] || 0);
  } catch {
    // The length is only used to know where to stop
  }
  try {
    title = (await getJson<{ title?: string }>(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`
    )).title || '';
  } catch {
    throw new SourceFetchError('This YouTube video is private, removed or cannot be opened.');
  }
  return { title, seconds };
}

interface ItunesEpisode {
  trackId?: number;
  trackName?: string;
  collectionName?: string;
  episodeUrl?: string;
  wrapperType?: string;
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function findEpisode(
  title: string,
  isMatch: (r: ItunesEpisode) => boolean
): Promise<{ title: string; audioUrl: string } | null> {
  if (!title) return null;
  const data = await getJson<{ results?: ItunesEpisode[] }>(
    `https://itunes.apple.com/search?media=podcast&entity=podcastEpisode&limit=50&term=${encodeURIComponent(title.slice(0, 150))}`
  );
  const hit = (data.results || []).find((r) => r.episodeUrl && isMatch(r));
  return hit ? { title: hit.trackName || title, audioUrl: hit.episodeUrl! } : null;
}

export async function podcastAudio(rawUrl: string): Promise<{ title: string; audioUrl: string }> {
  const url = new URL(rawUrl);
  if (url.hostname === 'podcasts.apple.com') {
    const show = /\/id(\d+)/.exec(url.pathname)?.[1];
    const episode = url.searchParams.get('i');
    if (!show || !episode) {
      throw new SourceFetchError('Please paste the link of one episode, not of the whole podcast.');
    }
    const data = await getJson<{ results?: ItunesEpisode[] }>(
      `https://itunes.apple.com/lookup?id=${show}&entity=podcastEpisode&limit=200`
    );
    const hit = (data.results || []).find((r) => String(r.trackId) === episode && r.episodeUrl);
    if (hit) return { title: hit.trackName || 'Podcast episode', audioUrl: hit.episodeUrl! };
    // The lookup only lists the newest 200 episodes: find an older one by the name on its page
    const page = await safeFetch(`https://podcasts.apple.com${url.pathname}?i=${episode}`, { maxBytes: 8_000_000 });
    const older = await findEpisode(htmlTitle(page.body.toString('utf8')), (r) => String(r.trackId) === episode);
    if (!older) throw new SourceFetchError('The audio of this episode was not found.');
    return older;
  }
  if (!/\/episode\//.test(url.pathname)) {
    throw new SourceFetchError('Please paste the link of one Spotify episode.');
  }
  // Spotify does not give out its audio, but most podcasts publish the same episode openly
  const info = await getJson<{ title?: string }>(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com${url.pathname}`)}`
  );
  const title = info.title || '';
  const hit = await findEpisode(title, (r) => plain(r.trackName || '') === plain(title));
  if (!hit) throw new SourceFetchError('This episode is only available inside Spotify, so it cannot be added.');
  return hit;
}

/** Free fallback when Google Search is not part of the Gemini plan. */
export async function searchWikipedia(query: string): Promise<Array<{ title: string; url: string }>> {
  const lang = /[\u0D00-\u0D7F]/.test(query) ? 'ml' : /[\u0600-\u06FF]/.test(query) ? 'ar' : 'en';
  const data = await getJson<{ query?: { search?: Array<{ title: string }> } }>(
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=10&srsearch=${encodeURIComponent(query)}`
  );
  return (data.query?.search || []).map((r) => ({
    title: `${r.title} — Wikipedia`,
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
  }));
}
