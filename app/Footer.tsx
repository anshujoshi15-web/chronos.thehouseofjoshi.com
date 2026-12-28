import { guides, repo } from "./guides";

const groups = [
  ["Chronos", ["about", "how-it-works", "fees", "networks", "premium"]],
  ["Guides", ["getting-started", "beneficiaries", "faq", "support"]],
  ["Trust & legal", ["security", "privacy", "terms"]],
] as const;

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="max-w-7xl mx-auto px-5 md:px-10">
        <div className="footer-grid">
          <div>
            <a className="inline-flex items-center gap-3" href="/">
              <img src="/hoj-chronos.png" alt="" width="52" height="52" />
              <span>
                <span className="eyebrow block">The House of Joshi</span>
                <span className="brand block">CHRONOS</span>
              </span>
            </a>
            <p className="mt-4 max-w-xs">
              A digital legacy vault with heartbeat check-ins and a beneficiary
              you choose.
            </p>
            <a className="gold inline-block mt-4" href="/">
              Vault dashboard →
            </a>
          </div>
          {groups.map(([name, keys]) => (
            <nav key={name} aria-label={name}>
              <h2 className="eyebrow mb-3">{name}</h2>
              {keys.map((key) => (
                <a key={key} href={"/" + key + "/"}>
                  {key === "faq" ? "FAQ" : guides[key].title}
                </a>
              ))}
              {name === "Trust & legal" && <a href={repo}>Source code ↗</a>}
            </nav>
          ))}
        </div>
        <div className="footer-base flex flex-wrap items-center justify-between gap-4 py-5 text-xs">
          <span>© {new Date().getFullYear()} The House of Joshi</span>
          <span className="gold">◆ &nbsp; Test assets only · Unaudited</span>
          <a href="/admin/">Admin console →</a>
        </div>
      </div>
    </footer>
  );
}
