import type { MetadataRoute } from "next";
import { SITE } from "@/components/landing/tools/catalog";

/*
  Every crawler may read the site. The AI search and user-fetch crawlers are named explicitly, so a
  future blanket rule, or a CDN bot filter, can't shut them out by accident: they are how pages get
  quoted in ChatGPT, Claude, Perplexity and Copilot answers.
  What WhatsApp messages carry (/files/, /card/) stays out of search by its X-Robots-Tag: noindex header
  (next.config.ts), never by a disallow here: Meta has to fetch those files to send them, and a crawler
  that is not allowed to fetch a page cannot see its noindex either.
*/
const AI_SEARCH = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "bingbot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: AI_SEARCH, allow: "/" },
      { userAgent: "*", allow: "/" },
    ],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
