/**
 * Forneria — la barre de recherche du forum : un vrai <form method="get">
 * vers /forum/recherche, qui marche sans JavaScript et depuis une page ISR
 * (rien à hydrater). Sur mobile, le bouton se replie sur son icône.
 */
import { Search } from "lucide-react";

export function SearchForm({ defaultValue = "", style }: { defaultValue?: string; style?: React.CSSProperties }) {
  return (
    <form action="/forum/recherche" method="get" role="search" className="forum-search" style={style}>
      <Search size={20} aria-hidden style={{ color: "var(--stone-400)", flex: "none" }} />
      <input
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder="Four électrique ou gaz ? Prix de revient ? Tape ta question…"
        aria-label="Rechercher dans le forum"
        maxLength={120}
        required
        minLength={2}
      />
      <button type="submit" className="forum-btn forum-btn--primary forum-btn--pill">
        <span>Rechercher</span>
        <Search size={18} aria-hidden className="forum-search-ico" />
      </button>
    </form>
  );
}
