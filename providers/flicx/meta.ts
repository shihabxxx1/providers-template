import { Info, ProviderContext } from "../types";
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

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const baseUrl = await resolveBaseUrl(providerContext);
  const target = resolveUrl(link, baseUrl);
  const { axios, cheerio, commonHeaders } = providerContext;
  let html: string;

  try {
    const response = await axios.get<string>(target, {
      headers: { ...commonHeaders, Referer: `${baseUrl}/` },
    });
    html = response.data;
  } catch (error) {
    throwProviderError("Flicx", "getMeta", error);
  }

  const $ = cheerio.load(html);
  const title =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("h1").first().text().trim() ||
    $("title").first().text().trim() ||
    "Untitled";
  const synopsis =
    $('meta[property="og:description"]').attr("content")?.trim() ||
    $('meta[name="description"]').attr("content")?.trim() ||
    "";
  const imagePath =
    $('meta[property="og:image"]').attr("content") ||
    $("img").first().attr("src") ||
    "";
  const isSeries = target.includes("/tv") || target.includes("/series");
  const imdbId = html.match(/\btt\d{7,10}\b/i)?.[0] || "";

  return {
    title,
    synopsis,
    image: imagePath ? resolveUrl(imagePath, baseUrl) : "",
    imdbId,
    type: isSeries ? "series" : "movie",
    linkList: [
      {
        title: "Watch Now",
        directLinks: [
          {
            title: "Watch on Flicx",
            link: target,
            type: isSeries ? "series" : "movie",
          },
        ],
      },
    ],
  };
};
