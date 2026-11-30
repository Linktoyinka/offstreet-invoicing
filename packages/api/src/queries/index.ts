import { exportQueries } from "./exports";
import { health } from "./health";
import { invoiceQueries } from "./invoices";
import { organisationQueries } from "./organisations";
import { permitQueries } from "./permits";
import { reportQueries } from "./reports";

/**
 * Reads, by namespace. Query procedures never change state; they return the
 * shapes the dashboard renders.
 */
export const queries = {
  health,
  organisations: organisationQueries,
  permits: permitQueries,
  invoices: invoiceQueries,
  reports: reportQueries,
  exports: exportQueries,
};
