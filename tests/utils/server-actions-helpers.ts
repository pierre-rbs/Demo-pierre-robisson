import { vi } from 'vitest';

/**
 * Helpers pour tester les Server Actions
 */

/**
 * Mock de FormData pour tester les Server Actions
 */
export const createMockFormData = (data: Record<string, string | Blob>): FormData => {
  const formData = new FormData();
  Object.entries(data).forEach(([key, value]) => {
    formData.append(key, value);
  });
  return formData;
};

/**
 * Helper pour attendre la résolution des promesses
 */
export const waitForPromises = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * Mock de cookies pour Next.js
 */
export const createMockCookies = () => ({
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
  getAll: vi.fn(() => []),
  has: vi.fn(() => false),
  clear: vi.fn(),
});

/**
 * Mock de headers pour Next.js
 */
export const createMockHeaders = () => ({
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
  has: vi.fn(() => false),
  forEach: vi.fn(),
  entries: vi.fn(() => []),
  keys: vi.fn(() => []),
  values: vi.fn(() => []),
});
