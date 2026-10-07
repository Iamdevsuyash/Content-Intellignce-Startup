/**
 * LinkedIn — professional conversation in the industry. LinkedIn has no public trends API and
 * blocks anonymous scraping, so this reads LinkedIn posts and articles that Google News indexes
 * (`site:linkedin.com` + industry terms + country, last 14 days). Job ads are filtered out.
 */
import { fetchText } from "../http";
import type { TrendQuery, TrendSource } from "../types";
import { googleNewsUrl, parseNewsRss } from "./google";

const JOB_RE = /\b(hiring|job|jobs|vacancy|vacancies|recruit|walk-?in|apply now|internship|openings?)\b|linkedin jobs/i;

export const linkedinSource: TrendSource = {
  id: "linkedin",
  label: "LinkedIn conversations",
  platform: "LinkedIn",
  async fetch(q: TrendQuery) {
    const fetchedAt = new Date().toISOString();
    const terms = q.keywords
      .slice(0, 3)
      .map((k) => (k.includes(" ") ? `"${k}"` : k))
      .join(" OR ");
    const query = `site:linkedin.com (${terms}) ${q.location.countryName} when:14d`;
    const xml = await fetchText(googleNewsUrl(query, q.location.hl, q.location.country), { signal: q.signal });
    const signals = parseNewsRss(xml, "linkedin", { level: "country", name: q.location.countryName }, fetchedAt)
      .filter((s) => !JOB_RE.test(s.title))
      .map((s) => ({ ...s, title: s.title.replace(/\s*[|–-]\s*LinkedIn.*$/i, "").trim(), imageCredit: "LinkedIn" }))
      .filter((s) => s.title.length > 15)
      .slice(0, q.limit);
    return { signals, via: "google-news-index" };
  },
};
