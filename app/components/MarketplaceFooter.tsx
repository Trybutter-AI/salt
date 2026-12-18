import Link from "next/link";
import { loginUrl, siteUrl } from "../../lib/urls";

/**
 * The footer under every public page, the same block as the one on Butter's
 * site: the logo, plain columns of links, one quiet line at the foot. About,
 * Butter Kit and the legal pages live on that site.
 */
export default function MarketplaceFooter() {
  return (
    <footer className="footer">
      <div className="footerTop">
        <Link href="/" className="footerLogo" aria-label="Butter marketplace">
          Butter
        </Link>
        <nav className="footerCols" aria-label="Footer">
          <div className="footerCol">
            <p className="footerLabel">Marketplace</p>
            <Link href="/" className="footerLink">
              Browse
            </Link>
            <Link href="/data-request" className="footerLink">
              Request data
            </Link>
            <Link href="/signup" className="footerLink">
              Request access
            </Link>
            <Link href="/login" className="footerLink">
              Log in
            </Link>
          </div>
          <div className="footerCol">
            <p className="footerLabel">Company</p>
            <a href={siteUrl("/about")} className="footerLink">
              About
            </a>
            <a href={siteUrl("/device")} className="footerLink">
              Butter Kit
            </a>
            <a href={loginUrl("/signup")} className="footerLink">
              Sell on Butter
            </a>
          </div>
          <div className="footerCol">
            <p className="footerLabel">Legal</p>
            <a href={siteUrl("/legal/privacy")} className="footerLink">
              Privacy
            </a>
            <a href={siteUrl("/legal/terms")} className="footerLink">
              Terms
            </a>
          </div>
        </nav>
      </div>
      <p className="footerNote">A marketplace for multi-modal human data</p>
    </footer>
  );
}
