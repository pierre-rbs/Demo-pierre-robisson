import { render, RenderOptions } from '@testing-library/react';
import { ReactElement, ReactNode } from 'react';

/**
 * Wrapper personnalisé pour les tests (peut inclure des providers)
 */
interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  // Ajoutez ici des options personnalisées si nécessaire
}

/**
 * Render personnalisé qui inclut tous les providers nécessaires
 */
export function renderWithProviders(
  ui: ReactElement,
  options?: CustomRenderOptions
) {
  // Wrapper avec tous les providers nécessaires
  const Wrapper = ({ children }: { children: ReactNode }) => {
    return <>{children}</>;
  };

  return render(ui, { wrapper: Wrapper, ...options });
}

/**
 * Re-export de tous les utilitaires de testing-library
 */
export * from '@testing-library/react';
export { renderWithProviders as render };
