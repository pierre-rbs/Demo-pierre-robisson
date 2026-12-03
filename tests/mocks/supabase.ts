import { vi } from 'vitest';

/**
 * Mock du client Supabase pour les tests
 * Utilisez createMockSupabaseClient() dans vos tests pour obtenir un client mocké
 */
export const createMockSupabaseClient = () => {
  const mockClient = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    like: vi.fn().mockReturnThis(),
    ilike: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    contains: vi.fn().mockReturnThis(),
    containedBy: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    overlaps: vi.fn().mockReturnThis(),
    filter: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    
    // Auth methods
    auth: {
      getUser: vi.fn().mockResolvedValue({ 
        data: { user: null }, 
        error: null 
      }),
      getSession: vi.fn().mockResolvedValue({ 
        data: { session: null }, 
        error: null 
      }),
      signIn: vi.fn().mockResolvedValue({ 
        data: { user: null, session: null }, 
        error: null 
      }),
      signUp: vi.fn().mockResolvedValue({ 
        data: { user: null, session: null }, 
        error: null 
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ 
        data: {}, 
        error: null 
      }),
      updateUser: vi.fn().mockResolvedValue({ 
        data: { user: null }, 
        error: null 
      }),
      setSession: vi.fn().mockResolvedValue({ 
        data: { session: null }, 
        error: null 
      }),
    },
    
    // Storage methods
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ data: null, error: null }),
        download: vi.fn().mockResolvedValue({ data: null, error: null }),
        remove: vi.fn().mockResolvedValue({ data: null, error: null }),
        list: vi.fn().mockResolvedValue({ data: [], error: null }),
        getPublicUrl: vi.fn().mockReturnValue({ 
          data: { publicUrl: 'http://mock-url.com' } 
        }),
      })),
    },
    
    // RPC methods
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  };

  return mockClient;
};

/**
 * Mock d'un utilisateur authentifié
 */
export const mockAuthenticatedUser = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  email: 'test@example.com',
  user_metadata: {
    full_name: 'Test User',
  },
  app_metadata: {},
  aud: 'authenticated',
  created_at: '2024-01-01T00:00:00Z',
};

/**
 * Mock d'une session authentifiée
 */
export const mockSession = {
  access_token: 'mock-access-token',
  refresh_token: 'mock-refresh-token',
  expires_in: 3600,
  expires_at: Date.now() + 3600000,
  token_type: 'bearer',
  user: mockAuthenticatedUser,
};

/**
 * Helper pour mocker createClient de @/lib/supabase/server
 */
export const mockSupabaseServer = () => {
  const mockClient = createMockSupabaseClient();
  
  vi.mock('@/lib/supabase/server', () => ({
    createClient: vi.fn(() => mockClient),
  }));
  
  return mockClient;
};

/**
 * Helper pour mocker createClient de @/lib/supabase/client
 */
export const mockSupabaseClient = () => {
  const mockClient = createMockSupabaseClient();
  
  vi.mock('@/lib/supabase/client', () => ({
    createClient: vi.fn(() => mockClient),
  }));
  
  return mockClient;
};
