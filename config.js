/**
 * Configuración de conexión a Supabase.
 *
 * 1. Ejecuta `supabase_setup.sql` en el SQL Editor de tu proyecto Supabase.
 * 2. Ve a Supabase -> Project Settings -> API -> Project API keys -> "anon public".
 * 3. Reemplaza 'TU_SUPABASE_ANON_KEY' por tu clave pública anon.
 */
export const SUPABASE_CONFIG = {
  url: 'https://ttwvifbqnqgkiquqwssf.supabase.co',
  table: 'Personas',
  anonKey: 'sb_publishable_l8a_-OjMXeUjbmbyJPd0Gg_b7r7FooF',
};

/**
 * Lista base de participantes (utilizada en Modo Demo si aún no se configura la anonKey).
 */
export const DEFAULT_PARTICIPANTS = [
  { id: 1, nombre: 'Selvin' },
  { id: 2, nombre: 'Vivi' },
  { id: 3, nombre: 'Mynor' },
  { id: 4, nombre: 'Sergio' },
  { id: 5, nombre: 'William' },
  { id: 6, nombre: 'Alejandra' },
  { id: 7, nombre: 'Flor' },
  { id: 8, nombre: 'Cristy' },
  { id: 9, nombre: 'Marilyn' },
  { id: 10, nombre: 'Juan' },
];

export function isSupabaseConfigured() {
  const key = (SUPABASE_CONFIG.anonKey || '').trim();
  return key.length > 20 && key !== 'TU_SUPABASE_ANON_KEY';
}
