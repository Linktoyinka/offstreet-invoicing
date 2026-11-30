import { router } from "../trpc";
import { health } from "./health";

/**
 * Reads. Query procedures never change state; they map storage rows to the
 * shapes the dashboard renders.
 */
export const queries = router({
  health,
});
