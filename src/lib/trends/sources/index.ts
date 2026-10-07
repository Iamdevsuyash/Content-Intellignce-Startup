import { calendarificSource } from "./calendarific";
import { gdeltSource } from "./gdelt";
import { googleTrendsRssSource } from "./google-trends-rss";
import type { TrendSource } from "./types";

export { SourceRateLimitedError, type SourceFetchContext, type TrendSource } from "./types";

/** Every trend source, in fetch order (GDELT last: it is slow and throttles). Disabled ones (missing keys, env switches) are skipped. */
export const TREND_SOURCES: TrendSource[] = [googleTrendsRssSource, calendarificSource, gdeltSource];
