import BuyerSidebar from "../components/buyer/BuyerSidebar";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { listCart } from "../../lib/cart";
import { countDue, PAYMENT_OPEN } from "../../lib/payments";

/**
 * The buyer app: the Get started chat, the sample room, SOWs and licenses, delivery, payment and settings,
 * with the sections down the left. Each page checks the session itself and
 * sends a signed-out visitor to the sign-in form, so this only decides
 * whether there is a sidebar to draw.
 */
export default async function BuyerAppLayout({ children }: { children: React.ReactNode }) {
  const buyer = await verifyBuyerSession();
  if (!buyer) return <>{children}</>;

  const [saved, due] = await Promise.all([
    listCart(buyer.inviteId).then((lines) => lines.length),
    !PAYMENT_OPEN ? null : buyer.buyerId === null ? 0 : countDue(buyer.buyerId),
  ]);

  return (
    <div className="buyerShell">
      <BuyerSidebar saved={saved} due={due} />
      <div className="buyerMain">{children}</div>
    </div>
  );
}
