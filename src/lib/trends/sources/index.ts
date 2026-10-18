import { autocompleteSource } from "./autocomplete";
import { calendarificSource } from "./calendarific";
import { gdeltSource } from "./gdelt";
import { googleNewsSource } from "./google-news";
import { googleTrendsRssSource } from "./google-trends-rss";
import { redditSource } from "./reddit";
import type { TrendSource } from "./types";
import { youtubeSource } from "./youtube";

export { SourceRateLimitedError, type SourceFetchContext, type TrendSource } from "./types";

/**
 * Every trend source, in fetch order: cheap single-request feeds first, multi-request ones next, GDELT
 * last (opt-in; it is slow and throttles). Disabled ones (missing keys, env switches) are skipped.
 */
export const TREND_SOURCES: TrendSource[] = [googleTrendsRssSource, calendarificSource, googleNewsSource, youtubeSource, autocompleteSource, redditSource, gdeltSource];
