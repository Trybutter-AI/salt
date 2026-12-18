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

  /* Rendered twice: as the header's cells, and as the rows of the menu a
     narrow screen opens. Only one of the two is ever displayed. */
  const accountActions = (
    <>
      <Link href="/data-request" className="marketNavSellLink">
        Request data
      </Link>
      <a
        href={session ? appUrl("/") : loginUrl("/signup")}
        className="marketNavSellLink"
      >
        Sell on Butter
      </a>
      {buyer ? (
        <>
          {/* The company the account belongs to. Someone invited with no
              company yet is shown by their email. */}
          <span className="marketNavAccount" title={buyer.email}>
            {buyer.company ?? buyer.email}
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
            Request access
          </Link>
        </>
      )}
    </>
  );

  return (
    <header className="marketNavWrap">
      {/* Ruled into cells as tall as the bar. See "The header as blocks" in
          globals.css. */}
      <nav className="marketNav">
        <Link href="/" className="navLogo" aria-label="Butter marketplace">
          Butter
        </Link>
        <div className="marketNavActions">{accountActions}</div>
        <MarketplaceMenu account={accountActions} />
      </nav>
      <SceneFilterBar />
    </header>
  );
}
