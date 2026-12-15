import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

export function formatWithTZ(timestamp: number, timezone: string, formatString: string) {
  return format(new TZDate(timestamp, timezone), formatString);
}
