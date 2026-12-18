import MarketplaceFooter from "../components/MarketplaceFooter";

/**
 * The pages anyone can open: the marketplace, the two doors into it and the
 * request form. Each is drawn inside the same frame as Butter's site, with
 * the same footer under it. See SITE FRAME in globals.css.
 */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="siteFrame">{children}</div>
      <MarketplaceFooter />
    </>
  );
}
