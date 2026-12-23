import BuyerSidebar from "../components/buyer/BuyerSidebar";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { listCart } from "../../lib/cart";
import { countQuoted } from "../../lib/orders";
import { countDue, PAYMENT_OPEN } from "../../lib/payments";

/**
 * The buyer app: the Get started chat, the sample room, work orders, SOWs and licenses,
 * delivery, people and settings, with the sections down the left. Each page checks the session itself and
 * sends a signed-out visitor to the sign-in form, so this only decides
 * whether there is a sidebar to draw.
 */
export default async function BuyerAppLayout({ children }: { children: React.ReactNode }) {
  const buyer = await verifyBuyerSession();
  if (!buyer) return <>{children}</>;

  /* Beside Orders: the ones with a price waiting on an answer. */
  const [saved, quoted, due] = await Promise.all([
    listCart(buyer).then((lines) => lines.length),
    buyer.buyerId === null ? 0 : countQuoted(buyer.buyerId),
    !PAYMENT_OPEN ? null : buyer.buyerId === null ? 0 : countDue(buyer.buyerId),
  ]);

  return (
    <div className="buyerShell">
      <BuyerSidebar saved={saved} quoted={quoted} due={due} market={buyer.buyerId !== null} />
      <div className="buyerMain">{children}</div>
    </div>
  );
}
