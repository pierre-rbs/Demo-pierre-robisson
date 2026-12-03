/**
 * Utilitaires pour les interactions avec la base de données
 */

/**
 * Convertit les chaînes vides en null pour éviter les erreurs de contraintes de validation
 * PostgreSQL/Supabase n'accepte pas les chaînes vides pour certains champs avec des contraintes CHECK
 */
export function sanitizeForDatabase<T extends Record<string, unknown>>(data: T): T {
  const sanitized = { ...data };
  
  for (const key in sanitized) {
    const value = sanitized[key];
    
    // Convertir les chaînes vides en null
    if (typeof value === 'string' && value.trim() === '') {
      (sanitized as Record<string, unknown>)[key] = null;
    }
    
    // Convertir les nombres undefined en null
    if (value === undefined) {
      (sanitized as Record<string, unknown>)[key] = null;
    }
  }
  
  return sanitized;
}

/**
 * Convertit spécifiquement les champs de type enum/contraintes CHECK
 * pour s'assurer qu'ils sont null plutôt que des chaînes vides
 */
export function sanitizeEnumFields<T extends Record<string, unknown>>(
  data: T, 
  enumFields: (keyof T)[]
): T {
  const sanitized = { ...data };
  
  enumFields.forEach(field => {
    const value = sanitized[field];
    if (typeof value === 'string' && value.trim() === '') {
      sanitized[field] = null as T[keyof T];
    }
  });
  
  return sanitized;
}
