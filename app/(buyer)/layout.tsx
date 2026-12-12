import BuyerTabs from "../components/buyer/BuyerTabs";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { listCart } from "../../lib/cart";

/**
 * The buyer app: the sample room and cart, SOWs and licenses, delivery,
 * people and assignments, under one row of tabs. Each page checks the session itself and
 * sends a signed-out visitor to the sign-in form, so this only decides
 * whether there are tabs to draw.
 */
export default async function BuyerAppLayout({ children }: { children: React.ReactNode }) {
  const buyer = await verifyBuyerSession();
  const cart = buyer ? (await listCart(buyer)).length : 0;

  return (
    <>
      {buyer && <BuyerTabs cart={cart} people={buyer.buyerId !== null} />}
      {children}
    </>
  );
}
