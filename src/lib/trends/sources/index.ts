import { autocompleteSource } from "./autocomplete";
import { calendarificSource } from "./calendarific";
import { festivalsSource } from "./festivals";
import { gdeltSource } from "./gdelt";
import { googleNewsSource } from "./google-news";
import { googleTrendsRssSource } from "./google-trends-rss";
import { redditSource } from "./reddit";
import type { TrendSource } from "./types";
import { weatherSource } from "./weather";
import { youtubeSource } from "./youtube";

export { SourceRateLimitedError, type SourceFetchContext, type TrendSource } from "./types";

/**
 * Every trend source, in fetch order: the local calendar first (no network), cheap single-request
 * feeds next, multi-request ones after, GDELT last (opt-in; it is slow and throttles). Weather makes a
 * request per city, so it runs after news and local search and cannot crowd them out of the run's time
 * budget. Disabled ones (missing keys, env switches) are skipped.
 */
export const TREND_SOURCES: TrendSource[] = [festivalsSource, googleTrendsRssSource, calendarificSource, googleNewsSource, youtubeSource, autocompleteSource, weatherSource, redditSource, gdeltSource];
