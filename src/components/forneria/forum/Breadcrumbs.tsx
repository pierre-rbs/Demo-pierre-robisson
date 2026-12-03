/**
 * Forneria — le fil d'Ariane des pages du forum (« Forum › Rubrique › Sujet »).
 * Le dernier élément, sans href, est la page courante : tronqué en une ligne
 * pour qu'un titre de 160 caractères ne casse pas l'en-tête.
 */
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type Crumb = { name: string; href?: string };

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Fil d'Ariane" className="forum-crumbs">
      {items.map((item, i) => (
        <span key={`${item.name}-${i}`} style={{ display: "contents" }}>
          {i > 0 && <ChevronRight size={14} aria-hidden />}
          {item.href ? (
            <Link href={item.href}>{item.name}</Link>
          ) : (
            <span className="forum-crumbs-cur" aria-current="page">
              {item.name}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
