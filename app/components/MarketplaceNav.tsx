import Link from "next/link";
import { verifyProviderSession } from "../../lib/provider-auth";
import { verifyBuyerSession } from "../../lib/buyer-auth";
import { logOutBuyer } from "../actions/buyer-auth";
import { appUrl, loginUrl } from "../../lib/urls";
import { SceneFilterBar } from "./MarketplaceFilters";
import MarketplaceMenu from "./MarketplaceMenu";

export default async function MarketplaceNav() {
  const [session, buyer] = await Promise.all([
    verifyProviderSession(),
    verifyBuyerSession(),
  ]);

  /* Rendered twice: in the wide header, and inside the mobile drawer.
     Only one of the two is ever displayed. */
  const accountActions = (
    <>
      {/* Signed out, this goes to the sign-in form and back. */}
      <Link href="/sample-room" className="marketNavSellLink">
        Sample room
      </Link>
      <Link href="/data-request" className="marketNavSellLink">
        Request data
      </Link>
      {/* Seller-side entry point: a text link, not a button, so it reads as
          a cross-audience aside rather than competing with the buyer CTAs. */}
      <a
        href={session ? appUrl("/") : loginUrl("/signup")}
        className="marketNavSellLink"
      >
        Sell on Butter
      </a>
      {buyer ? (
        <>
          {/* The buyer's own footage, which is the reason most of them sign
              in at all — so it sits in the header rather than behind the
              account name. */}
          <Link href="/portal" className="marketNavSellLink">
            Assignments
          </Link>
          <span className="marketNavAccount" title={buyer.email ?? buyer.username ?? undefined}>
            {buyer.name}
          </span>
          <form action={logOutBuyer}>
            <button type="submit" className="marketNavLogin">
              Log out
            </button>
          </form>
        </>
      ) : (
        <>
          <Link href="/login" className="marketNavLogin">
            Log in
          </Link>
          <Link href="/signup" className="marketNavSignup">
            Create an account
          </Link>
        </>
      )}
    </>
  );

  return (
    <header className="marketNavWrap">
      <nav className="marketNav">
        <MarketplaceMenu account={accountActions} />
        <Link href="/" className="navLogo" aria-label="Butter — marketplace">
          Butter
        </Link>
        {/* Holds the account actions to the right. */}
        <div className="marketNavCapabilities" />
        <div className="marketNavActions">{accountActions}</div>
      </nav>
      <SceneFilterBar />
    </header>
  );
}
