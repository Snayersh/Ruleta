import { SUPABASE_CONFIG, DEFAULT_PARTICIPANTS, isSupabaseConfigured } from './config.js';

const DEMO_DB_KEY = 'ruleta_demo_personas_v1';

export function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getEndpoint(query = '') {
  const base = SUPABASE_CONFIG.url.replace(/\/+$/, '');
  const table = encodeURIComponent(SUPABASE_CONFIG.table);
  return `${base}/rest/v1/${table}${query}`;
}

function getHeaders(extra = {}) {
  return {
    apikey: SUPABASE_CONFIG.anonKey,
    Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function secureRandomIndex(length) {
  if (length <= 1) return 0;
  if (window.crypto && window.crypto.getRandomValues) {
    const maxUnbiased = Math.floor(0xffffffff / length) * length;
    const arr = new Uint32Array(1);
    let val = 0;
    do {
      window.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= maxUnbiased);
    return val % length;
  }
  return Math.floor(Math.random() * length);
}

/**
 * Selecciona un ganador válido sin permitirse a sí mismo y evitando el bloqueo
 * matemático (deadlock) en el penúltimo giro.
 */
export function selectDeadlockSafeWinner(personas, playerCanonicalName) {
  const playerNorm = normalizeName(playerCanonicalName);
  const available = personas.filter((p) => p.disponible === true);
  const eligible = available.filter((p) => normalizeName(p.nombre) !== playerNorm);

  if (eligible.length === 0) {
    return null;
  }

  // Prevención de deadlock: cuando quedan 2 disponibles y falta 1 persona más por girar,
  // si esa última persona sigue disponible en la ruleta, debemos asignarla ahora
  // para que no se quede únicamente con su propio nombre al final.
  const spunPlayers = new Set(
    personas
      .filter((p) => p.sorteado_por)
      .map((p) => normalizeName(p.sorteado_por))
  );

  const otherPendingPlayers = personas.filter((p) => {
    const norm = normalizeName(p.nombre);
    return norm !== playerNorm && !spunPlayers.has(norm);
  });

  if (available.length === 2 && otherPendingPlayers.length === 1) {
    const lastSpinnerNorm = normalizeName(otherPendingPlayers[0].nombre);
    const forcedChoice = eligible.find(
      (p) => normalizeName(p.nombre) === lastSpinnerNorm
    );
    if (forcedChoice) {
      return forcedChoice;
    }
  }

  return eligible[secureRandomIndex(eligible.length)];
}

// ---------- Modo Demo Local (cuando aún no se pega la anonKey) ----------

function loadDemoPersonas() {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignorar error de lectura y reiniciar demo
  }
  const initial = DEFAULT_PARTICIPANTS.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    disponible: true,
    sorteado_por: null,
    sorteado_en: null,
  }));
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(initial));
  return initial;
}

function saveDemoPersonas(list) {
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(list));
}

export function resetDemoDatabase() {
  localStorage.removeItem(DEMO_DB_KEY);
}

// ---------- Errores tipados ----------

export class RouletteError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RouletteError';
    this.code = code;
  }
}

// ---------- API principal (Supabase REST + fallback Demo) ----------

export async function fetchPersonas() {
  if (!isSupabaseConfigured()) {
    return loadDemoPersonas();
  }

  const url = getEndpoint('?select=id,nombre,disponible,sorteado_por,sorteado_en&order=id.asc');
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: getHeaders(),
      cache: 'no-store',
    });
  } catch {
    throw new RouletteError(
      'NETWORK',
      'No se pudo conectar con Supabase. Verifica tu conexión a internet.'
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new RouletteError(
        'AUTH',
        'Acceso denegado por Supabase. Verifica tu anonKey en config.js y las políticas RLS.'
      );
    }
    if (response.status === 404) {
      throw new RouletteError(
        'NOT_FOUND',
        'No se encontró la tabla "Personas" en Supabase. Ejecuta primero supabase_setup.sql.'
      );
    }
    throw new RouletteError(
      'SERVER',
      `Error al consultar Supabase (HTTP ${response.status}).`
    );
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new RouletteError('INVALID_DATA', 'Respuesta inesperada desde Supabase.');
  }
  return data;
}

/**
 * Realiza el sorteo de forma atómica:
 * 1. Lee el estado más reciente de "Personas".
 * 2. Verifica que el jugador exista y no haya girado antes.
 * 3. Elige un nombre disponible distinto al jugador (evitando deadlock).
 * 4. Ejecuta PATCH condicional (?id=eq.X&disponible=eq.true) para evitar colisiones
 *    si dos personas giran en el mismo instante.
 */
export async function drawPersonaForPlayer(inputName) {
  const inputNorm = normalizeName(inputName);
  if (!inputNorm) {
    throw new RouletteError('INVALID_PLAYER', 'Por favor ingresa tu nombre antes de girar.');
  }

  // Modo Demo (local)
  if (!isSupabaseConfigured()) {
    const personas = loadDemoPersonas();
    const player = personas.find((p) => normalizeName(p.nombre) === inputNorm);
    if (!player) {
      throw new RouletteError(
        'UNKNOWN_PLAYER',
        'Ese nombre no está en la lista de participantes.'
      );
    }

    const alreadySpun = personas.some(
      (p) => p.sorteado_por && normalizeName(p.sorteado_por) === inputNorm
    );
    if (alreadySpun) {
      throw new RouletteError(
        'ALREADY_SPUN',
        `${player.nombre} ya realizó su giro en este sorteo.`
      );
    }

    const winner = selectDeadlockSafeWinner(personas, player.nombre);
    if (!winner) {
      throw new RouletteError(
        'NO_AVAILABLE',
        'Ya no quedan nombres disponibles para sortear.'
      );
    }

    const now = new Date().toISOString();
    const updated = personas.map((p) =>
      p.id === winner.id
        ? { ...p, disponible: false, sorteado_por: player.nombre, sorteado_en: now }
        : p
    );
    saveDemoPersonas(updated);

    return {
      player: player.nombre,
      winner: { ...winner, disponible: false, sorteado_por: player.nombre, sorteado_en: now },
      personas: updated,
      eligibleCountBeforeSpin: personas.filter(
        (p) => p.disponible && normalizeName(p.nombre) !== inputNorm
      ).length,
    };
  }

  // Modo Producción (Supabase REST con bloqueo optimista y reintentos)
  const MAX_RETRIES = 6;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const personas = await fetchPersonas();

    const player = personas.find((p) => normalizeName(p.nombre) === inputNorm);
    if (!player) {
      throw new RouletteError(
        'UNKNOWN_PLAYER',
        'Ese nombre no está registrado en la lista de participantes.'
      );
    }

    const alreadySpun = personas.some(
      (p) => p.sorteado_por && normalizeName(p.sorteado_por) === inputNorm
    );
    if (alreadySpun) {
      throw new RouletteError(
        'ALREADY_SPUN',
        `${player.nombre} ya realizó su giro en este sorteo.`
      );
    }

    const eligibleBefore = personas.filter(
      (p) => p.disponible === true && normalizeName(p.nombre) !== inputNorm
    );

    const winner = selectDeadlockSafeWinner(personas, player.nombre);
    if (!winner) {
      throw new RouletteError(
        'NO_AVAILABLE',
        'Ya no quedan nombres disponibles en la ruleta.'
      );
    }

    const patchUrl = getEndpoint(`?id=eq.${encodeURIComponent(winner.id)}&disponible=eq.true`);
    const payload = {
      disponible: false,
      sorteado_por: player.nombre,
      sorteado_en: new Date().toISOString(),
    };

    let patchRes;
    try {
      patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers: getHeaders({ Prefer: 'return=representation' }),
        body: JSON.stringify(payload),
      });
    } catch {
      throw new RouletteError(
        'NETWORK',
        'Se perdió la conexión al guardar el resultado en Supabase. Intenta nuevamente.'
      );
    }

    if (patchRes.status === 409) {
      throw new RouletteError(
        'ALREADY_SPUN',
        `${player.nombre} ya realizó su giro en este sorteo.`
      );
    }

    if (!patchRes.ok) {
      if (patchRes.status === 401 || patchRes.status === 403) {
        throw new RouletteError(
          'AUTH',
          'Supabase rechazó la actualización. Revisa las políticas RLS de supabase_setup.sql.'
        );
      }
      throw new RouletteError(
        'SERVER',
        `No se pudo guardar el resultado en Supabase (HTTP ${patchRes.status}).`
      );
    }

    const updatedRows = await patchRes.json();
    if (Array.isArray(updatedRows) && updatedRows.length > 0) {
      const claimed = updatedRows[0];
      const nextPersonas = personas.map((p) => (p.id === claimed.id ? claimed : p));
      return {
        player: player.nombre,
        winner: claimed,
        personas: nextPersonas,
        eligibleCountBeforeSpin: eligibleBefore.length,
      };
    }

    // Si updatedRows está vacío, alguien más tomó exactamente ese nombre hace milisegundos.
    // Reintentamos automáticamente con la lista actualizada.
  }

  throw new RouletteError(
    'CONFLICT',
    'Hubo mucha actividad al mismo tiempo. Por favor intenta girar nuevamente.'
  );
}
