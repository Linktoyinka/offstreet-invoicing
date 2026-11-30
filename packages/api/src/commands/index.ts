import { invoiceCommands } from "./invoices";

/**
 * Writes, by namespace. Each command validates its input, changes state in
 * one place and returns only what the caller needs to refresh its view.
 */
export const commands = {
  invoices: invoiceCommands,
};
