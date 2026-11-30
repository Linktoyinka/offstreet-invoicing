import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "./memory-store";
import { describeReadsContract } from "./testing/reads-contract";
import { describeCardPaymentContract } from "./testing/card-payment-contract";
import { describeHistoryContract } from "./testing/history-contract";
import { describeLifecycleContract } from "./testing/lifecycle-contract";
import { describeWritesContract } from "./testing/writes-contract";

const writable = MemoryStore.withSampleData();

const store = MemoryStore.withSampleData();
describeReadsContract("MemoryStore", () => store);

describe("MemoryStore", () => {
  it("copies its input, so one test cannot leak into another", async () => {
    const a = MemoryStore.withSampleData();
    const b = MemoryStore.withSampleData();
    // @ts-expect-error reaching into protected state on purpose
    a.data.permits.length = 0;
    expect((await b.listPermits({ organisationId: "qvu-main", billing: "all" }, 1, 1)).total).toBeGreaterThan(
      0,
    );
  });

  it("starts empty when given no data", async () => {
    expect(await new MemoryStore().listOrganisations()).toEqual([]);
  });
});

describeWritesContract("MemoryStore", () => writable);

const lifecycle = MemoryStore.withSampleData();
describeLifecycleContract("MemoryStore", () => lifecycle);

let historic: MemoryStore;
beforeAll(async () => {
  historic = await MemoryStore.withSampleHistory();
});
describeHistoryContract("MemoryStore", () => historic);

const cards = MemoryStore.withSampleData();
describeCardPaymentContract("MemoryStore", () => cards);
