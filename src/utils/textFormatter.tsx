import React from 'react';

/**
 * Utilitaires pour formater le texte des descriptions
 */

/**
 * Formate une description d'expérience professionnelle en remplaçant les sauts de ligne
 * par des éléments JSX appropriés pour un meilleur affichage visuel
 */
export function formatDescription(description: string): React.ReactNode {
  if (!description) return null;

  // Diviser le texte en paragraphes basés sur les doubles sauts de ligne
  const paragraphs = description.split('\n\n').filter(p => p.trim());

  return paragraphs.map((paragraph, index) => {
    // Vérifier si le paragraphe contient des puces
    if (paragraph.includes('•')) {
      // Diviser en lignes et traiter chaque ligne
      const lines = paragraph.split('\n').filter(line => line.trim());
      
      return (
        <div key={index} className="mb-4">
          {lines.map((line, lineIndex) => {
            const trimmedLine = line.trim();
            
            // Si la ligne commence par une puce
            if (trimmedLine.startsWith('•')) {
              return (
                <div key={lineIndex} className="flex items-start mb-2">
                  <span className="w-2 h-2 bg-blue-500 rounded-full mt-2 mr-3 flex-shrink-0"></span>
                  <span className="text-gray-700 leading-relaxed">
                    {trimmedLine.substring(1).trim()}
                  </span>
                </div>
              );
            }
            
            // Si la ligne semble être un titre (se termine par ":")
            if (trimmedLine.endsWith(':')) {
              return (
                <div key={lineIndex} className="font-semibold text-gray-900 mb-2 mt-3">
                  {trimmedLine}
                </div>
              );
            }
            
            // Ligne normale
            return (
              <div key={lineIndex} className="text-gray-700 leading-relaxed mb-2">
                {trimmedLine}
              </div>
            );
          })}
        </div>
      );
    }
    
    // Paragraphe normal sans puces
    return (
      <div key={index} className="text-gray-700 leading-relaxed mb-4">
        {paragraph.trim()}
      </div>
    );
  });
}

/**
 * Formate une description simple en remplaçant les sauts de ligne par des <br />
 * Pour les cas où on veut juste préserver les sauts de ligne
 */
export function formatSimpleDescription(description: string): React.ReactNode {
  if (!description) return null;

  return description.split('\n').map((line, index) => (
    <span key={index}>
      {line}
      {index < description.split('\n').length - 1 && <br />}
    </span>
  ));
}

/**
 * Convertit une description en texte brut vers un format plus lisible
 * en ajoutant des sauts de ligne et des puces appropriés
 */
export function enhanceTextFormat(text: string): string {
  if (!text) return '';

  // Remplacer les patterns courants par un formatage amélioré
  let enhanced = text
    // Remplacer "Missions :" par "Missions principales :\n\n"
    .replace(/Missions\s*:\s*/gi, 'Missions principales :\n\n')
    // Remplacer "- " par "• " pour les puces
    .replace(/^-\s+/gm, '• ')
    // Ajouter des sauts de ligne après chaque puce pour plus de lisibilité
    .replace(/•\s*([^•]+?)(?=\s*•|$)/g, '• $1\n\n')
    // Nettoyer les sauts de ligne multiples
    .replace(/\n{3,}/g, '\n\n')
    // Ajouter des sauts de ligne avant les sections communes
    .replace(/(Réalisations|Responsabilités|Compétences développées|Projets)/gi, '\n$1 :\n\n')
    .trim();

  return enhanced;
}
