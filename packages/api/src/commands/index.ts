import { router } from "../trpc";

/**
 * Writes. Each command validates its input, changes state in one place and
 * returns only what the caller needs to refresh its view. Invoice drafting,
 * sending and payment commands are added here as those features land.
 */
export const commands = router({});
