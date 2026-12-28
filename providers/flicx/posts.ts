import { Post, ProviderContext } from "../types";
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

async function fetchPosts(
  url: string,
  baseUrl: string,
  signal: AbortSignal,
  providerContext: ProviderContext,
): Promise<Post[]> {
  const { axios, cheerio, commonHeaders } = providerContext;
  let html: string;

  try {
    const response = await axios.get<string>(url, {
      headers: { ...commonHeaders, Referer: `${baseUrl}/` },
      signal,
    });
    html = response.data;
  } catch (error) {
    throwProviderError("Flicx", "getPosts", error);
  }

  const $ = cheerio.load(html);
  const posts: Post[] = [];
  const seenLinks = new Set<string>();

  $("a[href]").each((_, element) => {
    const anchor = $(element);
    const href = anchor.attr("href") || "";
    if (!/(?:movie|tv|watch|series)/i.test(href)) return;

    const imageElement = anchor.find("img").first();
    const imagePath = imageElement.attr("src") || imageElement.attr("data-src");
    if (!imagePath) return;

    const link = resolveUrl(href, baseUrl);
    if (seenLinks.has(link)) return;
    seenLinks.add(link);

    posts.push({
      title:
        imageElement.attr("alt")?.trim() ||
        anchor.text().trim() ||
        "Untitled",
      link,
      image: resolveUrl(imagePath, baseUrl),
    });
  });

  return posts;
}

export const getPosts = async function ({
  filter,
  page,
  signal,
  providerContext,
}: {
  filter: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const baseUrl = await resolveBaseUrl(providerContext);
  const path = filter || "/";
  const target = resolveUrl(path, baseUrl);
  const separator = target.includes("?") ? "&" : "?";
  const url = page > 1 ? `${target}${separator}page=${page}` : target;

  return fetchPosts(url, baseUrl, signal, providerContext);
};

export const getSearchPosts = async function ({
  searchQuery,
  page,
  signal,
  providerContext,
}: {
  searchQuery: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const baseUrl = await resolveBaseUrl(providerContext);
  const url = `${baseUrl}/?s=${encodeURIComponent(searchQuery)}&page=${page}`;
  return fetchPosts(url, baseUrl, signal, providerContext);
};
