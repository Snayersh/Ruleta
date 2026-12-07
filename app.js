import { isSupabaseConfigured } from './config.js';
import {
  fetchPersonas,
  drawPersonaForPlayer,
  normalizeName,
  resetDemoDatabase,
} from './supabase.js';
import { MysteryWheel, SoundEngine, launchConfetti } from './wheel.js';

const LIVE_STORAGE_KEY = 'ruleta_giro_dispositivo_v1';
const DEMO_STORAGE_KEY = 'ruleta_demo_giro_dispositivo_v1';

function getStorageKey() {
  return isSupabaseConfigured() ? LIVE_STORAGE_KEY : DEMO_STORAGE_KEY;
}

function getSavedDeviceSpin() {
  try {
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.player && parsed.winner) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function saveDeviceSpin(record) {
  localStorage.setItem(getStorageKey(), JSON.stringify(record));
}

function formatDateTime(isoString) {
  try {
    const d = new Date(isoString);
    return new Intl.DateTimeFormat('es', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return '';
  }
}

// ---------- Referencias DOM ----------
const els = {
  confettiCanvas: document.getElementById('confetti-canvas'),
  demoBanner: document.getElementById('demo-banner'),
  demoResetBtn: document.getElementById('demo-reset-btn'),

  soundToggle: document.getElementById('sound-toggle'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),

  wheelCanvas: document.getElementById('wheel-canvas'),
  wheelPointer: document.getElementById('wheel-pointer'),
  wheelStatus: document.getElementById('wheel-status'),
  wheelSubstatus: document.getElementById('wheel-substatus'),

  panelLoading: document.getElementById('panel-loading'),
  panelError: document.getElementById('panel-error'),
  errorMessage: document.getElementById('error-message'),
  retryBtn: document.getElementById('retry-btn'),

  panelSpin: document.getElementById('panel-spin'),
  spinForm: document.getElementById('spin-form'),
  playerInput: document.getElementById('player-name-input'),
  nameChips: document.getElementById('name-chips'),
  formFeedback: document.getElementById('form-feedback'),
  spinBtn: document.getElementById('spin-btn'),

  panelLocked: document.getElementById('panel-locked'),
  lockedPlayerName: document.getElementById('locked-player-name'),
  savedResultName: document.getElementById('saved-result-name'),
  toggleRevealBtn: document.getElementById('toggle-reveal-btn'),
  savedResultTime: document.getElementById('saved-result-time'),

  panelFinished: document.getElementById('panel-finished'),

  confirmModal: document.getElementById('confirm-modal'),
  confirmPlayerName: document.getElementById('confirm-player-name'),
  confirmCancelBtn: document.getElementById('confirm-cancel-btn'),
  confirmGoBtn: document.getElementById('confirm-go-btn'),

  resultModal: document.getElementById('result-modal'),
  resultPlayerName: document.getElementById('result-player-name'),
  resultWinnerName: document.getElementById('result-winner-name'),
  resultCloseBtn: document.getElementById('result-close-btn'),
};

// ---------- Estado ----------
const state = {
  personas: [],
  selectedPlayer: null,
  isBusy: false,
  isResultVisible: false,
  pointerTimeout: null,
};

const sound = new SoundEngine();
const wheel = new MysteryWheel(els.wheelCanvas, {
  onTick: (intensity) => {
    sound.playTick(intensity);
    els.wheelPointer.classList.add('is-ticking');
    clearTimeout(state.pointerTimeout);
    state.pointerTimeout = setTimeout(() => {
      els.wheelPointer.classList.remove('is-ticking');
    }, 65);
  },
});

// ---------- Utilidades UI ----------

function showPanel(panelName) {
  els.panelLoading.hidden = panelName !== 'loading';
  els.panelError.hidden = panelName !== 'error';
  els.panelSpin.hidden = panelName !== 'spin';
  els.panelLocked.hidden = panelName !== 'locked';
  els.panelFinished.hidden = panelName !== 'finished';
}

function setFeedback(message = '', type = 'error') {
  els.formFeedback.textContent = message;
  els.formFeedback.classList.toggle('is-info', type === 'info');
}

function getAvailableCount(personas = state.personas) {
  return personas.filter((p) => p.disponible === true).length;
}

function updateWheelStatus(customTitle = null, customSub = null) {
  if (customTitle !== null) {
    els.wheelStatus.textContent = customTitle;
    els.wheelSubstatus.textContent = customSub ?? '';
    return;
  }

  const total = state.personas.length;
  const available = getAvailableCount();
  const completed = total - available;

  if (total === 0) {
    els.wheelStatus.textContent = 'Sin participantes cargados';
    els.wheelSubstatus.textContent = '';
    return;
  }

  if (available === 0) {
    els.wheelStatus.textContent = 'Todos los nombres ya fueron sorteados';
    els.wheelSubstatus.textContent = `${total} de ${total} turnos completados`;
    return;
  }

  els.wheelStatus.textContent = '';
  els.wheelSubstatus.textContent =
    completed > 0
      ? `${completed} de ${total} turnos realizados`
      : '';
}

function hasPlayerAlreadySpun(playerName) {
  const norm = normalizeName(playerName);
  return state.personas.some(
    (p) => p.sorteado_por && normalizeName(p.sorteado_por) === norm
  );
}

function renderParticipantChips() {
  els.nameChips.innerHTML = '';

  const pendingParticipants = state.personas.filter(
    (persona) => !hasPlayerAlreadySpun(persona.nombre)
  );

  pendingParticipants.forEach((persona) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'name-chip';
    btn.textContent = persona.nombre;
    btn.dataset.norm = normalizeName(persona.nombre);
    btn.setAttribute('aria-pressed', 'false');

    btn.addEventListener('click', () => {
      if (state.isBusy) return;
      els.playerInput.value = persona.nombre;
      syncSelectedPlayerFromInput();
      els.playerInput.focus();
    });

    els.nameChips.appendChild(btn);
  });
}

function syncSelectedPlayerFromInput() {
  const raw = els.playerInput.value;
  const norm = normalizeName(raw);

  const match = state.personas.find((p) => normalizeName(p.nombre) === norm) || null;
  state.selectedPlayer = match;

  // Resaltar chip coincidente (sin revelar disponibilidad)
  const chips = els.nameChips.querySelectorAll('.name-chip');
  chips.forEach((chip) => {
    const isSelected = Boolean(match) && chip.dataset.norm === norm;
    chip.classList.toggle('is-selected', isSelected);
    chip.setAttribute('aria-pressed', String(isSelected));
  });

  if (!raw.trim()) {
    setFeedback('');
    els.spinBtn.disabled = true;
    return;
  }

  if (!match) {
    setFeedback('Escribe exactamente un nombre de la lista o tócalo arriba.');
    els.spinBtn.disabled = true;
    return;
  }

  // Verificar si esa persona ya realizó su giro en la base de datos
  if (hasPlayerAlreadySpun(match.nombre)) {
    setFeedback(`${match.nombre} ya realizó su giro en este sorteo.`);
    els.spinBtn.disabled = true;
    return;
  }

  // Verificar si aún existe al menos un nombre disponible distinto al jugador
  const eligibleCount = state.personas.filter(
    (p) => p.disponible === true && normalizeName(p.nombre) !== norm
  ).length;

  if (eligibleCount === 0) {
    setFeedback('Ya no quedan nombres válidos disponibles para sortear.');
    els.spinBtn.disabled = true;
    return;
  }

  setFeedback(`Listo, ${match.nombre}. Tu nombre quedará excluido de tu giro.`, 'info');
  els.spinBtn.disabled = false;
}

function renderLockedPanel(savedRecord, revealImmediately = false) {
  state.isResultVisible = revealImmediately;
  els.lockedPlayerName.textContent = savedRecord.player;
  els.savedResultTime.textContent = savedRecord.date
    ? `Registrado el ${formatDateTime(savedRecord.date)}`
    : '';
  updateSecretVisibility(savedRecord.winner);
  showPanel('locked');
}

function updateSecretVisibility(winnerName) {
  if (state.isResultVisible) {
    els.savedResultName.textContent = winnerName;
    els.savedResultName.classList.remove('is-masked');
    els.toggleRevealBtn.textContent = 'Ocultar nombre';
  } else {
    els.savedResultName.textContent = '••••••••';
    els.savedResultName.classList.add('is-masked');
    els.toggleRevealBtn.textContent = 'Mostrar nombre';
  }
}

function openConfirmModal(playerName) {
  els.confirmPlayerName.textContent = playerName;
  els.confirmModal.hidden = false;
  els.confirmGoBtn.focus();
}

function closeConfirmModal() {
  els.confirmModal.hidden = true;
}

function openResultModal(playerName, winnerName) {
  els.resultPlayerName.textContent = playerName;
  els.resultWinnerName.textContent = winnerName;
  els.resultModal.hidden = false;
  els.resultCloseBtn.focus();
}

function closeResultModal() {
  els.resultModal.hidden = true;
}

// ---------- Carga inicial ----------

async function initApp() {
  els.demoBanner.hidden = isSupabaseConfigured();
  showPanel('loading');

  try {
    const personas = await fetchPersonas();
    state.personas = personas;

    const availableCount = getAvailableCount(personas);
    wheel.setSliceCount(availableCount);
    updateWheelStatus();

    const savedSpin = getSavedDeviceSpin();
    if (savedSpin) {
      // En recargas posteriores se oculta por defecto para privacidad
      renderLockedPanel(savedSpin, false);
      return;
    }

    if (availableCount === 0) {
      showPanel('finished');
      return;
    }

    renderParticipantChips();
    els.playerInput.value = '';
    syncSelectedPlayerFromInput();
    showPanel('spin');
  } catch (err) {
    els.errorMessage.textContent =
      err?.message || 'Ocurrió un problema inesperado al cargar el sorteo.';
    wheel.setSliceCount(0);
    updateWheelStatus('Sin conexión con el sorteo', '');
    showPanel('error');
  }
}

// ---------- Flujo del giro ----------

async function executeSpin() {
  if (state.isBusy || !state.selectedPlayer) return;

  // Doble verificación de bloqueo local (por si había otra pestaña abierta)
  const existingLocal = getSavedDeviceSpin();
  if (existingLocal) {
    closeConfirmModal();
    renderLockedPanel(existingLocal, false);
    return;
  }

  const chosenPlayer = state.selectedPlayer;
  const slicesBeforeSpin = Math.max(1, getAvailableCount(state.personas));

  closeConfirmModal();
  state.isBusy = true;
  els.playerInput.disabled = true;
  els.spinBtn.disabled = true;
  els.nameChips.querySelectorAll('.name-chip').forEach((c) => {
    c.disabled = true;
  });

  setFeedback('');
  updateWheelStatus('Preparando tu giro secreto...', 'Consultando disponibilidad');

  let result;
  try {
    result = await drawPersonaForPlayer(chosenPlayer.nombre);
  } catch (err) {
    state.isBusy = false;
    els.playerInput.disabled = false;
    els.nameChips.querySelectorAll('.name-chip').forEach((c) => {
      c.disabled = false;
    });

    // Refrescar lista si hubo cambio en Supabase
    try {
      state.personas = await fetchPersonas();
      wheel.setSliceCount(getAvailableCount(state.personas));
      renderParticipantChips();
    } catch {
      // mantener estado actual si falla el refresco
    }

    updateWheelStatus();
    syncSelectedPlayerFromInput();
    setFeedback(err?.message || 'No se pudo completar el sorteo. Intenta de nuevo.');
    return;
  }

  // Guardar inmediatamente en localStorage para impedir recargar a mitad del giro
  const deviceRecord = {
    player: result.player,
    winner: result.winner.nombre,
    date: result.winner.sorteado_en || new Date().toISOString(),
  };
  saveDeviceSpin(deviceRecord);

  // Girar la ruleta (mostrando únicamente casillas misteriosas "?")
  updateWheelStatus('Girando la ruleta...', '¡Mucha suerte!');
  await wheel.spin(slicesBeforeSpin);

  // Actualizar estado con el nombre ya retirado de la ruleta
  state.personas = result.personas;
  state.isBusy = false;

  sound.playWinChime();
  launchConfetti(els.confettiCanvas);

  // Mostrar resultado en modal y preparar panel bloqueado detrás
  openResultModal(deviceRecord.player, deviceRecord.winner);
  renderLockedPanel(deviceRecord, true);

  // Al cerrar o después de una breve pausa visual, actualizar las casillas restantes
  setTimeout(() => {
    wheel.setSliceCount(getAvailableCount(state.personas));
    updateWheelStatus();
  }, 450);
}

// ---------- Eventos ----------

els.playerInput.addEventListener('input', () => {
  syncSelectedPlayerFromInput();
});

els.spinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (state.isBusy) return;
  syncSelectedPlayerFromInput();
  if (!state.selectedPlayer || els.spinBtn.disabled) return;
  openConfirmModal(state.selectedPlayer.nombre);
});

els.confirmCancelBtn.addEventListener('click', () => {
  closeConfirmModal();
  els.playerInput.focus();
});

els.confirmGoBtn.addEventListener('click', () => {
  executeSpin();
});

els.resultCloseBtn.addEventListener('click', () => {
  closeResultModal();
});

els.toggleRevealBtn.addEventListener('click', () => {
  const saved = getSavedDeviceSpin();
  if (!saved) return;
  state.isResultVisible = !state.isResultVisible;
  updateSecretVisibility(saved.winner);
});

els.retryBtn.addEventListener('click', () => {
  initApp();
});

els.soundToggle.addEventListener('click', () => {
  const nextEnabled = !sound.enabled;
  sound.setEnabled(nextEnabled);
  els.soundToggle.setAttribute('aria-pressed', String(nextEnabled));
  els.soundToggle.title = nextEnabled ? 'Sonido activado' : 'Sonido silenciado';
  els.iconSoundOn.hidden = !nextEnabled;
  els.iconSoundOff.hidden = nextEnabled;
});

els.demoResetBtn.addEventListener('click', () => {
  if (isSupabaseConfigured()) return;
  localStorage.removeItem(DEMO_STORAGE_KEY);
  resetDemoDatabase();
  closeConfirmModal();
  closeResultModal();
  initApp();
});

// Cerrar modal de confirmación con Escape o clic en el fondo
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.confirmModal.hidden) {
      closeConfirmModal();
    } else if (!els.resultModal.hidden) {
      closeResultModal();
    }
  }
});

els.confirmModal.addEventListener('click', (e) => {
  if (e.target === els.confirmModal) {
    closeConfirmModal();
  }
});

// Sincronizar bloqueo si el usuario gira en otra pestaña del mismo dispositivo
window.addEventListener('storage', (e) => {
  if (e.key === getStorageKey() && e.newValue) {
    const saved = getSavedDeviceSpin();
    if (saved) {
      closeConfirmModal();
      renderLockedPanel(saved, false);
      fetchPersonas()
        .then((list) => {
          state.personas = list;
          wheel.setSliceCount(getAvailableCount(list));
          updateWheelStatus();
        })
        .catch(() => {});
    }
  }
});

// Arrancar aplicación
initApp();
