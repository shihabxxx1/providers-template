import type { ProviderContext } from "../types";

const DEFAULT_BASE_URL = "https://fli.cx";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: `${DEFAULT_BASE_URL}/`,
};

async function resolveBaseUrl(ctx?: ProviderContext): Promise<string> {
  const saved = await ctx?.storage?.get?.("baseUrl");
  const raw =
    typeof saved === "string" && saved.trim() ? saved.trim() : DEFAULT_BASE_URL;
  return raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

async function fetchHtml(url: string, baseUrl: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      ...HEADERS,
      Referer: `${baseUrl}/`,
    },
  });
  if (!res.ok) {
    throw new Error(`Flicx request failed (${res.status}): ${url}`);
  }
  return res.text();
}

function parsePosts(html: string, baseUrl: string) {
  const items: Array<{ title: string; link: string; image: string }> = [];
  const regex =
    /<a[^>]+href=["']([^"']*(?:movie|tv|watch|series)[^"']*)["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["'][^>]*alt=["']([^"']*)["']/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const [, href, img, title] = match;
    items.push({
      title: title.trim() || "Untitled",
      link: href.startsWith("http") ? href : `${baseUrl}${href}`,
      image: img.startsWith("http") ? img : `${baseUrl}${img}`,
    });
  }

  return items;
}

export async function getCatalog(
  page = 1,
  _filter?: string,
  ctx?: ProviderContext
) {
  const baseUrl = await resolveBaseUrl(ctx);
  const url = page > 1 ? `${baseUrl}/?page=${page}` : `${baseUrl}/`;
  const html = await fetchHtml(url, baseUrl);
  return parsePosts(html, baseUrl);
}

export async function getSearch(
  query: string,
  page = 1,
  ctx?: ProviderContext
) {
  const baseUrl = await resolveBaseUrl(ctx);
  const url = `${baseUrl}/?s=${encodeURIComponent(query)}&page=${page}`;
  const html = await fetchHtml(url, baseUrl);
  return parsePosts(html, baseUrl);
}

export async function getMeta(link: string, ctx?: ProviderContext) {
  const baseUrl = await resolveBaseUrl(ctx);
  const target = link.startsWith("http") ? link : `${baseUrl}${link}`;
  const html = await fetchHtml(target, baseUrl);

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : "Untitled";

  return {
    title,
    synopsis: "",
    image: "",
    type:
      target.includes("/tv") || target.includes("/series") ? "series" : "movie",
    linkList: [
      {
        title: "Watch Now",
        directLinks: [{ title: "Default Server", link: target }],
      },
    ],
  };
}

export async function getStream(link: string, ctx?: ProviderContext) {
  const baseUrl = await resolveBaseUrl(ctx);
  const target = link.startsWith("http") ? link : `${baseUrl}${link}`;
  const html = await fetchHtml(target, baseUrl);

  const streams: Array<{ server: string; link: string; type: string }> = [];
  const matches =
    html.match(/https?:\/\/[^"'\s]+\.(?:m3u8|mp4)[^"'\s]*/gi) || [];

  for (const streamUrl of Array.from(new Set(matches))) {
    streams.push({
      server: "Flicx",
      link: streamUrl,
      type: streamUrl.includes(".m3u8") ? "m3u8" : "mp4",
    });
  }

  return streams;
}
