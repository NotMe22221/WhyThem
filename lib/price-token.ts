import "server-only";
import { signFor, signingReady, verifyFor } from "@/lib/session";
import { PRICE_GRACE_MS } from "@/lib/money";

/**
 * Proof of the price a checkout page actually showed. The page carries a server-signed token per product (product,
 * cents, when it was rendered); /api/checkout honours that price only if the token verifies, is for the product being
 * bought and is under PRICE_GRACE_MS old. A number typed into the request can't buy an old, lower price.
 */
export type PricedProduct = "snapshot" | "pro" | "dfy";
const TAG = "price1";
/** Clock skew allowed between the server that rendered the page and the one taking the payment. */
const SKEW_MS = 60_000;

export function priceToken(product: PricedProduct, cents: number, now = Date.now()) {
  // No signing key: no token, and checkout simply charges the live price.
  if (!signingReady()) return "";
  return signFor("price", `${TAG}:${product}:${Math.round(cents)}:${now}`);
}

/** The price a valid, recent token for `product` vouches for, or undefined (missing, forged, other product, too old). */
export function shownPriceCents(token: string | undefined | null, product: PricedProduct, now = Date.now()): number | undefined {
  const v = verifyFor("price", token);
  if (!v) return undefined;
  const [tag, p, c, at, ...rest] = v.split(":");
  if (tag !== TAG || p !== product || rest.length) return undefined;
  const cents = Number(c);
  const issued = Number(at);
  if (!Number.isSafeInteger(cents) || cents <= 0 || !Number.isSafeInteger(issued)) return undefined;
  if (issued > now + SKEW_MS || now - issued > PRICE_GRACE_MS) return undefined;
  return cents;
}
