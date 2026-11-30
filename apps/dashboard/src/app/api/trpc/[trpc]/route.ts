import { appRouter, createContext } from "@offstreet/api";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { getPaymentGateway } from "@/server/payments";
import { getStores } from "@/server/stores";

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: async () => {
      const payments = getPaymentGateway();
      return createContext({
        ...(await getStores()),
        ...(payments ? { payments } : {}),
        // Links in emails and Checkout return URLs point back at this app.
        origin: new URL(req.url).origin,
      });
    },
    onError({ path, error }) {
      if (process.env.NODE_ENV !== "production") {
        console.error(`tRPC error on ${path ?? "<no path>"}:`, error.message);
      }
    },
  });
}

export { handler as GET, handler as POST };
