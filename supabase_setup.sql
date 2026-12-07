-- ============================================================================
-- Script SQL para Supabase - Ruleta Secreta
-- Endpoint REST: https://ttwvifbqnqgkiquqwssf.supabase.co/rest/v1/Personas
-- ============================================================================
-- Instrucciones:
-- 1. Abre tu proyecto en Supabase -> SQL Editor -> New query
-- 2. Pega todo este script y haz clic en "Run"
-- 3. Copia tu clave pública "anon" desde Project Settings -> API
--    y pégala en config.js (campo anonKey).
-- ============================================================================

-- 1. Crear tabla "Personas" (con P mayúscula para coincidir con /rest/v1/Personas)
CREATE TABLE IF NOT EXISTS public."Personas" (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  disponible BOOLEAN NOT NULL DEFAULT TRUE,
  sorteado_por TEXT NULL,
  sorteado_en TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Regla a nivel de base de datos: nadie puede sacarse a sí mismo
  CONSTRAINT chk_no_auto_sorteo CHECK (
    sorteado_por IS NULL
    OR lower(trim(sorteado_por)) <> lower(trim(nombre))
  )
);

-- 2. Índice único parcial: cada participante solo puede girar una vez
CREATE UNIQUE INDEX IF NOT EXISTS idx_personas_sorteado_por_unico
  ON public."Personas" (lower(trim(sorteado_por)))
  WHERE sorteado_por IS NOT NULL;

-- 3. Insertar los 10 participantes iniciales (idempotente)
INSERT INTO public."Personas" (id, nombre, disponible, sorteado_por, sorteado_en)
VALUES
  (1,  'Selvin',    TRUE, NULL, NULL),
  (2,  'Vivi',      TRUE, NULL, NULL),
  (3,  'Mynor',     TRUE, NULL, NULL),
  (4,  'Sergio',    TRUE, NULL, NULL),
  (5,  'William',   TRUE, NULL, NULL),
  (6,  'Alejandra', TRUE, NULL, NULL),
  (7,  'Flor',      TRUE, NULL, NULL),
  (8,  'Cristy',    TRUE, NULL, NULL),
  (9,  'Marilyn',   TRUE, NULL, NULL),
  (10, 'Juan',      TRUE, NULL, NULL)
ON CONFLICT (id) DO UPDATE
  SET nombre = EXCLUDED.nombre;

-- 4. Configurar permisos mínimos para la API pública (anon / authenticated)
REVOKE ALL ON public."Personas" FROM anon, authenticated;
GRANT SELECT ON public."Personas" TO anon, authenticated;
GRANT UPDATE (disponible, sorteado_por, sorteado_en) ON public."Personas" TO anon, authenticated;

-- 5. Habilitar Row Level Security (RLS) y políticas seguras
ALTER TABLE public."Personas" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir lectura publica de Personas" ON public."Personas";
CREATE POLICY "Permitir lectura publica de Personas"
  ON public."Personas"
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Permitir marcar persona disponible como sorteada" ON public."Personas";
CREATE POLICY "Permitir marcar persona disponible como sorteada"
  ON public."Personas"
  FOR UPDATE
  TO anon, authenticated
  USING (disponible = TRUE)
  WITH CHECK (disponible = FALSE AND sorteado_por IS NOT NULL);

-- ============================================================================
-- UTILIDAD: Si en el futuro quieres reiniciar todo el sorteo desde cero,
-- ejecuta únicamente la línea comentada de abajo en el SQL Editor:
-- ============================================================================
-- UPDATE public."Personas" SET disponible = TRUE, sorteado_por = NULL, sorteado_en = NULL;
