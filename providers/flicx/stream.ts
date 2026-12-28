import { Stream, ProviderContext } from "../types";
import { throwProviderError } from "../providerErrors";

const DEFAULT_BASE_URL = "https://fli.cx";

async function resolveBaseUrl(providerContext: ProviderContext): Promise<string> {
  const configured = await providerContext.kvStore.get<string>("baseUrlOverride");
  const legacy = await providerContext.kvStore.get<string>("baseUrl");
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

  const isDirectLink = /\.(?:m3u8|mp4)(?:[?#]|$)/i.test(target);
  const matches = isDirectLink
    ? []
    : html.match(/https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4)[^"'\s<>]*/gi) || [];
  const urls = isDirectLink ? [target] : Array.from(new Set(matches));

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
