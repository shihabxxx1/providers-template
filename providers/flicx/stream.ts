import { Stream, ProviderContext } from "../types";
import { throwProviderError } from "../providerErrors";

const DEFAULT_BASE_URL = "https://fli.cx";

async function resolveBaseUrl(providerContext: ProviderContext): Promise<string> {
  const store = providerContext.kvStore;
  const configured = await store?.get?.<string>("baseUrlOverride");
  const legacy = await store?.get?.<string>("baseUrl");
  const override =
    typeof configured === "string" && configured.trim() ? configured : legacy;
  const baseUrl =
    typeof override === "string" && override.trim()
      ? override.trim()
      : DEFAULT_BASE_URL;
  return baseUrl.replace(/\/+$/, "");
}

function resolveUrl(path: string, baseUrl: string): string {
  if (path.startsWith("//")) return `https:${path}`;
  return /^https?:\/\//i.test(path)
    ? path
    : `${baseUrl}${path.startsWith("/") ? "" : "/"}${path}`;
}

function qualityFromUrl(url: string): string | undefined {
  const match = url.match(/(?:2160|1080|720|480|360)p?/i);
  return match?.[0].replace(/p$/i, "");
}

function addMediaUrl(
  value: string | undefined,
  pageUrl: string,
  urls: Set<string>,
): void {
  if (!value) return;

  const candidate = value
    .trim()
    .replace(/\\u002f/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&")
    .replace(/[),;]+$/, "");
  if (!candidate) return;

  try {
    const url = new URL(candidate, pageUrl);
    if (
      /^https?:$/.test(url.protocol) &&
      /\.(?:m3u8|mp4)$/i.test(url.pathname)
    ) {
      urls.add(url.toString());
    }
  } catch {
    return;
  }
}

function extractMediaUrls(
  html: string,
  pageUrl: string,
  providerContext: ProviderContext,
): string[] {
  const urls = new Set<string>();
  const normalizedHtml = html
    .replace(/\\u002f/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&");

  // Keep the legacy extractor's absolute-URL pattern for links embedded in scripts.
  const matches =
    normalizedHtml.match(/https?:\/\/[^"'\s]+\.(?:m3u8|mp4)[^"'\s]*/gi) || [];
  matches.forEach((url) => addMediaUrl(url, pageUrl, urls));

  const $ = providerContext.cheerio.load(html);
  $("video, source, iframe, a[href], [data-src], [data-url]").each(
    (_, element) => {
      const node = $(element);
      ["src", "data-src", "href", "data-url"].forEach((attribute) => {
        addMediaUrl(node.attr(attribute), pageUrl, urls);
      });
    },
  );

  return Array.from(urls);
}

export const getStream = async function ({
  link,
  signal,
  providerContext,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  const baseUrl = await resolveBaseUrl(providerContext);
  const target = resolveUrl(link, baseUrl);
  let html: string;

  if (/\.(?:m3u8|mp4)(?:[?#]|$)/i.test(target)) {
    html = target;
  } else {
    const { axios, commonHeaders } = providerContext;
    try {
      const response = await axios.get<string>(target, {
        headers: { ...commonHeaders, Referer: `${baseUrl}/` },
        signal,
      });
      html = response.data;
    } catch (error) {
      throwProviderError("Flicx", "getStream", error);
    }
  }

  const urls = extractMediaUrls(html, target, providerContext);
  if (/\.(?:m3u8|mp4)(?:[?#]|$)/i.test(target) && !urls.includes(target)) {
    urls.unshift(target);
  }

  const streams: Stream[] = urls.map((url) => ({
    server: "Flicx",
    link: url,
    type: /\.m3u8(?:[?#]|$)/i.test(url) ? "m3u8" : "mp4",
    quality: qualityFromUrl(url),
    headers: { ...providerContext.commonHeaders, Referer: `${baseUrl}/` },
  }));

  return streams.sort((a, b) => {
    const aIsMp4 = a.type === "mp4";
    const bIsMp4 = b.type === "mp4";
    return isDownload
      ? Number(bIsMp4) - Number(aIsMp4)
      : Number(aIsMp4) - Number(bIsMp4);
  });
};
