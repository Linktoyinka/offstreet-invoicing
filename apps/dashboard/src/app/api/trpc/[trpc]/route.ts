import { appRouter, createContext } from "@offstreet/api";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { getStores } from "@/server/stores";

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: async () => createContext(await getStores()),
    onError({ path, error }) {
      if (process.env.NODE_ENV !== "production") {
        console.error(`tRPC error on ${path ?? "<no path>"}:`, error.message);
      }
    },
  });
}

export { handler as GET, handler as POST };
