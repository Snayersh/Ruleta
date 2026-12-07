# Ruleta Secreta

Aplicación web responsiva para realizar un sorteo secreto de nombres conectada a Supabase (`https://ttwvifbqnqgkiquqwssf.supabase.co/rest/v1/Personas`).

## Características

- **Nombres ocultos en la ruleta:** las casillas muestran únicamente `?` y el nombre ganador se revela solo cuando la ruleta se detiene.
- **Exclusión automática del jugador:** antes de girar, cada persona escribe o selecciona su nombre (por ejemplo, *Flor*) y su propio nombre queda excluido automáticamente tanto en el frontend como en la base de datos.
- **Sin repeticiones:** cada nombre que sale se marca como `disponible = false` en Supabase usando actualización condicional atómica para evitar choques si dos personas giran al mismo tiempo.
- **Prevención de bloqueo final (deadlock):** en el penúltimo giro se evita que la última persona quede únicamente con su propio nombre disponible.
- **1 giro por dispositivo (`localStorage`):** una vez realizado el giro, queda guardado y bloqueado en el dispositivo. En recargas futuras el resultado aparece oculto detrás de un botón para mayor privacidad.
- **100% responsiva:** diseñada para móviles, tablets y escritorio sin necesidad de pasos de compilación.

## Configuración paso a paso

### 1. Crear la tabla y cargar los 10 nombres en Supabase

1. Abre tu proyecto en [Supabase](https://supabase.com/dashboard).
2. Ve a **SQL Editor → New query**.
3. Copia y ejecuta el contenido completo de [`supabase_setup.sql`](./supabase_setup.sql).

Esto creará la tabla `public."Personas"` (exactamente con `P` mayúscula para `/rest/v1/Personas`), insertará los 10 participantes (`Selvin`, `Vivi`, `Mynor`, `Sergio`, `William`, `Alejandra`, `Flor`, `Cristy`, `Marilyn`, `Juan`), agregará reglas contra auto-sorteo y habilitará políticas RLS seguras.

### 2. Configurar tu clave pública (`anon key`)

1. En Supabase ve a **Project Settings → API**.
2. Copia el valor de **Project API keys → `anon` `public`**.
3. Abre [`config.js`](./config.js) y reemplaza `TU_SUPABASE_ANON_KEY`:

```js
export const SUPABASE_CONFIG = {
  url: 'https://ttwvifbqnqgkiquqwssf.supabase.co',
  table: 'Personas',
  anonKey: 'AQUI_TU_ANON_KEY',
};
```

> Mientras no pegues tu `anonKey`, la página funcionará en **Modo Demo local** para que puedas probarla de inmediato.

### 3. Publicar la página gratis con GitHub Pages

1. En este repositorio de GitHub ve a **Settings → Pages**.
2. En **Source**, selecciona **Deploy from a branch**.
3. Elige la rama `main` y la carpeta `/ (root)`, luego haz clic en **Save**.
4. En un minuto tendrás el enlace público listo para compartir por WhatsApp.

## Reiniciar el sorteo

Cuando quieras iniciar un nuevo sorteo desde cero, ejecuta en el **SQL Editor** de Supabase:

```sql
UPDATE public."Personas"
SET disponible = TRUE, sorteado_por = NULL, sorteado_en = NULL;
```

*(Nota: si una persona ya había girado en su teléfono en un sorteo anterior, deberá limpiar los datos del sitio o abrir en otra sesión para girar en el nuevo sorteo).*
