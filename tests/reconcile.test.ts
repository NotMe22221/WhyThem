import { beforeEach, describe, expect, it, vi } from "vitest";

const retrieve = vi.fn();
const onCheckoutCompleted = vi.fn();
vi.mock("server-only", () => ({}));
const update = vi.fn(() => ({ set: () => ({ where: async () => undefined }) }));
vi.mock("@/lib/db", () => ({ getDb: async () => ({ update }), schema: { orders: { metadata: "metadata", id: "id" } } }));
vi.mock("@/lib/stripe", () => ({ stripe: () => ({ checkout: { sessions: { retrieve } } }) }));
vi.mock("@/lib/fulfill", () => ({ onCheckoutCompleted: (...a: unknown[]) => onCheckoutCompleted(...a) }));

const { reconcileOrder } = await import("@/lib/reconcile");
const order = { id: "o1", status: "pending", stripeCheckoutSessionId: "cs_1" };

describe("reconcileOrder (missed-webhook safety net)", () => {
  beforeEach(() => {
    retrieve.mockReset();
    onCheckoutCompleted.mockReset();
  });

  it("fulfils a paid, complete session that belongs to the order", async () => {
    retrieve.mockResolvedValue({ id: "cs_1", status: "complete", payment_status: "paid", metadata: { orderId: "o1" } });
    expect(await reconcileOrder(order)).toBe(true);
    expect(onCheckoutCompleted).toHaveBeenCalledTimes(1);
  });

  it("does nothing for orders that aren't waiting, or have no session", async () => {
    expect(await reconcileOrder({ ...order, status: "paid" })).toBe(false);
    expect(await reconcileOrder({ ...order, stripeCheckoutSessionId: null })).toBe(false);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("does nothing when Stripe says it isn't paid, isn't complete, or the session is another order's", async () => {
    retrieve.mockResolvedValueOnce({ status: "open", payment_status: "unpaid", metadata: { orderId: "o1" } });
    retrieve.mockResolvedValueOnce({ status: "complete", payment_status: "unpaid", metadata: { orderId: "o1" } });
    retrieve.mockResolvedValueOnce({ status: "complete", payment_status: "paid", metadata: { orderId: "other" } });
    expect(await reconcileOrder(order)).toBe(false);
    expect(await reconcileOrder(order)).toBe(false);
    expect(await reconcileOrder(order)).toBe(false);
    expect(onCheckoutCompleted).not.toHaveBeenCalled();
  });

  it("marks expired sessions so the sweep stops checking them", async () => {
    update.mockClear();
    retrieve.mockResolvedValue({ status: "expired", payment_status: "unpaid", metadata: { orderId: "o1" } });
    expect(await reconcileOrder(order)).toBe(false);
    expect(update).toHaveBeenCalledTimes(1);
    expect(onCheckoutCompleted).not.toHaveBeenCalled();
  });

  it("never throws when Stripe errors", async () => {
    retrieve.mockRejectedValue(new Error("network"));
    expect(await reconcileOrder(order)).toBe(false);
  });
});
