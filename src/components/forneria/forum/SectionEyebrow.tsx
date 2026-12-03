/**
 * Forneria — le titre de section du forum : un eyebrow Oswald suivi d'un
 * filet qui court jusqu'au bord (« Démarrer ———— »).
 */
export function SectionEyebrow({ children, id, style }: { children: React.ReactNode; id?: string; style?: React.CSSProperties }) {
  return (
    <div className="forum-group-head" style={style}>
      <h2 className="forum-eyebrow" id={id}>
        {children}
      </h2>
    </div>
  );
}
