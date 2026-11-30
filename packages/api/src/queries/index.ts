import { router } from "../trpc";
import { health } from "./health";
import { organisationQueries } from "./organisations";
import { permitQueries } from "./permits";

/**
 * Reads. Query procedures never change state; they return the shapes the
 * dashboard renders.
 */
export const queries = router({
  health,
  organisations: organisationQueries,
  permits: permitQueries,
});
