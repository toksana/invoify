import { localIsoDate } from "../localDate";

/**
 * The first moment of its local day. Not "hour 0": where daylight saving
 * starts at midnight (São Paulo until 2019) that day has no 00:00.
 */
export const isStartOfLocalDay = (date: Date): boolean =>
    localIsoDate(new Date(date.getTime() - 1)) !== localIsoDate(date);
