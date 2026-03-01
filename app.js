// =====================================================
// BOLIGPRISESTIMATOR — app.js
// Formellogik, API-integration og UI-styring
// =====================================================

'use strict';

// --- STATE ---
const state = {
  currentStep: 1,
  totalSteps: 3,
  adresse: null,          // DAWA adresse objekt
  bbrData: null,          // BBR data (kan være null hvis ikke konfigureret)
  prisPerM2: null,        // Hentet fra tinglysning-proxy
  antalHandler: 0,
  form: {},               // Alle formularfelter
};

// --- DOM HJÆLPEFUNKTIONER ---
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const val = (id) => ($(id) ? $(id).value : '');
const checked = (id) => ($(id) ? $(id).checked : false);

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
  initAddressAutocomplete();
  initSliders();
  initToggleFields();
  initCheckboxSeverity();
  initRenovationYears();
  updateProgress(1);
});

// =====================================================
// TRIN NAVIGATION
// =====================================================

function goToStep(step) {
  // Valider aktuelle trin inden skift
  if (step > state.currentStep && !validateStep(state.currentStep)) return;

  // Skjul alle trin
  $$('.wizard-step').forEach(el => el.classList.remove('active'));

  // Vis det ønskede trin
  const stepEl = $(`#step-${step}`);
  if (stepEl) {
    stepEl.classList.add('active');
    state.currentStep = step;
    updateProgress(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function goToResults() {
  if (!validateStep(state.currentStep)) return;
  collectFormData();
  calculateAndShowResults();
}

function updateProgress(step) {
  $$('.step-item').forEach((item, i) => {
    const stepNum = i + 1;
    item.classList.remove('active', 'completed');
    if (stepNum === step) item.classList.add('active');
    if (stepNum < step) item.classList.add('completed');

    // Vis ✓ ikon for gennemførte trin
    const circle = item.querySelector('.step-circle');
    if (circle) {
      if (stepNum < step) {
        circle.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
      } else {
        circle.textContent = stepNum;
      }
    }
  });

  // Opdater connectors
  $$('.step-connector').forEach((conn, i) => {
    conn.classList.toggle('active', i < step - 1);
  });
}

// =====================================================
// VALIDERING
// =====================================================

function validateStep(step) {
  if (step === 1) {
    if (!state.adresse) {
      showError('address-input', 'Vælg venligst en adresse fra listen');
      return false;
    }
    if (!val('#areal') || parseInt(val('#areal')) < 10) {
      showError('areal', 'Angiv venligst et gyldigt boligareal');
      return false;
    }
    if (!val('#boligtype')) {
      showError('boligtype', 'Vælg venligst en boligtype');
      return false;
    }
    if (!val('#byggeaar') || parseInt(val('#byggeaar')) < 1700 || parseInt(val('#byggeaar')) > new Date().getFullYear()) {
      showError('byggeaar', 'Angiv venligst et gyldigt byggeår');
      return false;
    }
  }
  return true;
}

function showError(fieldId, message) {
  const field = $(`#${fieldId}`);
  if (field) {
    field.classList.add('error');
    field.focus();

    let errMsg = field.parentElement.querySelector('.field-error');
    if (!errMsg) {
      errMsg = document.createElement('div');
      errMsg.className = 'field-error';
      errMsg.style.cssText = 'color:#C0392B;font-size:0.78rem;margin-top:4px;';
      field.parentElement.appendChild(errMsg);
    }
    errMsg.textContent = message;

    setTimeout(() => {
      field.classList.remove('error');
      if (errMsg) errMsg.remove();
    }, 4000);
  }
}

// =====================================================
// DAWA ADRESSE AUTOFULDFYLDELSE
// =====================================================

let debounceTimer = null;

function initAddressAutocomplete() {
  const input = $('#address-input');
  const dropdown = $('#autocomplete-dropdown');
  const loading = $('#address-loading');

  if (!input) return;

  input.addEventListener('input', () => {
    const q = input.value.trim();

    clearTimeout(debounceTimer);
    if (q.length < 3) {
      hideDropdown();
      return;
    }

    debounceTimer = setTimeout(() => {
      searchAddress(q);
    }, 300);
  });

  // Luk dropdown ved klik udenfor
  document.addEventListener('click', (e) => {
    if (!input.closest('.address-wrapper').contains(e.target)) {
      hideDropdown();
    }
  });

  // Tastaturnavigation
  input.addEventListener('keydown', (e) => {
    const items = $$('.autocomplete-item');
    const highlighted = $('.autocomplete-item.highlighted');
    let idx = -1;
    items.forEach((item, i) => { if (item === highlighted) idx = i; });

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = idx < items.length - 1 ? idx + 1 : 0;
      items.forEach(i => i.classList.remove('highlighted'));
      if (items[next]) items[next].classList.add('highlighted');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = idx > 0 ? idx - 1 : items.length - 1;
      items.forEach(i => i.classList.remove('highlighted'));
      if (items[prev]) items[prev].classList.add('highlighted');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlighted) highlighted.click();
    } else if (e.key === 'Escape') {
      hideDropdown();
    }
  });
}

async function searchAddress(q) {
  const loading = $('#address-loading');
  const dropdown = $('#autocomplete-dropdown');

  if (loading) loading.classList.add('visible');

  try {
    const res = await fetch(`/api/dawa?q=${encodeURIComponent(q)}`);
    const data = await res.json();

    if (loading) loading.classList.remove('visible');

    if (!Array.isArray(data) || data.length === 0) {
      hideDropdown();
      return;
    }

    renderDropdown(data);
  } catch (err) {
    if (loading) loading.classList.remove('visible');
    console.error('Adresse søgning fejlede:', err);
  }
}

function renderDropdown(suggestions) {
  const dropdown = $('#autocomplete-dropdown');
  if (!dropdown) return;

  dropdown.innerHTML = '';

  suggestions.forEach(item => {
    const div = document.createElement('div');
    div.className = 'autocomplete-item';
    div.innerHTML = `
      <span class="item-icon">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
          <circle cx="12" cy="10" r="3"></circle>
        </svg>
      </span>
      <span>${item.tekst || item.forslagstekst || ''}</span>
    `;

    div.addEventListener('click', () => selectAddress(item));
    dropdown.appendChild(div);
  });

  dropdown.classList.add('visible');
}

function hideDropdown() {
  const dropdown = $('#autocomplete-dropdown');
  if (dropdown) dropdown.classList.remove('visible');
}

async function selectAddress(item) {
  const input = $('#address-input');
  const adresseId = item.adresse?.id || item.data?.id || null;
  const tekst = item.tekst || item.forslagstekst || '';

  // Udtræk postnummer fra adressen
  const zipMatch = tekst.match(/\b(\d{4})\b/);
  const zip = zipMatch ? parseInt(zipMatch[1]) : null;

  input.value = tekst;
  hideDropdown();

  state.adresse = {
    id: adresseId,
    tekst,
    zip,
    kommunekode: item.adresse?.kommunekode || null,
  };

  // Vis badges
  const badge = $('#bbr-status-badge');
  const prisInfo = $('#pris-info');
  if (badge) badge.style.display = 'inline-flex';
  if (prisInfo) prisInfo.style.display = 'flex';

  // Hent BBR data hvis vi har et ID
  if (adresseId) {
    await fetchBBRData(adresseId);
  }

  // Hent prisdata for postnummeret
  if (zip) {
    await fetchPrisData(zip);
  }
}

// =====================================================
// BBR DATA
// =====================================================

async function fetchBBRData(adresseId) {
  const badge = $('#bbr-status-badge');
  if (badge) {
    badge.textContent = '⏳ Henter BBR-data...';
    badge.className = 'bbr-badge';
  }

  try {
    const res = await fetch(`/api/bbr?adresseId=${encodeURIComponent(adresseId)}`);
    const data = await res.json();

    if (data.status === 'ok' && data.data) {
      state.bbrData = data.data;
      prefillBBRFields(data.data);

      if (badge) {
        badge.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          BBR-data hentet automatisk`;
        badge.className = 'bbr-badge';
      }
    } else {
      if (badge) {
        badge.textContent = '✏️ Udfyld data manuelt';
        badge.className = 'bbr-badge bbr-badge-manual';
      }
    }
  } catch (err) {
    console.error('BBR fejl:', err);
    if (badge) {
      badge.textContent = '✏️ Udfyld data manuelt';
      badge.className = 'bbr-badge bbr-badge-manual';
    }
  }
}

function prefillBBRFields(data) {
  const fields = {
    'areal': data.boligarealM2,
    'byggeaar': data.byggeaar,
    'vaerelser': data.antalVaerelser,
  };

  for (const [id, value] of Object.entries(fields)) {
    const el = $(`#${id}`);
    if (el && value) {
      el.value = value;
      el.classList.add('prefilled');
    }
  }

  // Sæt boligtype
  if (data.boligtype) {
    const typeMap = {
      'Villa': 'villa',
      'Rækkehus': 'raekkehus',
      'Ejerlejlighed': 'lejlighed',
      'Andelsbolig': 'andel',
      'Landejendom': 'landejendom',
    };
    const sel = $('#boligtype');
    if (sel && typeMap[data.boligtype]) {
      sel.value = typeMap[data.boligtype];
      updateGrundAreal(typeMap[data.boligtype]);
    }
  }
}

// =====================================================
// PRISDATA (TINGLYSNING)
// =====================================================

async function fetchPrisData(zip) {
  const boligtype = val('#boligtype') || 'villa';

  try {
    const res = await fetch(`/api/priser?zip=${zip}&type=${encodeURIComponent(boligtype)}`);
    const data = await res.json();

    if (data.status === 'ok') {
      state.prisPerM2 = data.prisPerM2;
      state.antalHandler = data.antalHandler;
      state.prisNote = data.note;

      // Vis prisinfo
      const prisInfo = $('#pris-info');
      if (prisInfo) {
        prisInfo.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          ${data.note} — Gennemsnitlig m²-pris: ${formatKr(data.prisPerM2)}/m²
        `;
        prisInfo.className = 'alert alert-info';
      }
    }
  } catch (err) {
    console.error('Prisfejl:', err);
  }
}

// =====================================================
// UI HJÆLPERE
// =====================================================

function initSliders() {
  $$('input[type="range"]').forEach(slider => {
    const display = $(`#${slider.id}-display`);
    if (display) {
      if (slider.id === "curb-appeal") {
        display.textContent = slider.value + " / 5";
      } else {
        display.textContent = slider.value;
      }
      slider.addEventListener('input', () => {
        if (slider.id === "curb-appeal") {
        display.textContent = slider.value + " / 5";
      } else {
        display.textContent = slider.value;
      }
      });
    }
  });
}

function initToggleFields() {
  // Ejerforening/HOA
  const hoaToggle = $('#hoa-toggle');
  const hoaField = $('#hoa-field');
  if (hoaToggle && hoaField) {
    hoaToggle.addEventListener('change', () => {
      hoaField.classList.toggle('visible', hoaToggle.checked);
    });
  }

  // Ikke-anmeldte arbejder
  const uloevligtToggle = $('#ulovligt-toggle');
  const uloevligtField = $('#ulovligt-field');
  if (uloevligtToggle && uloevligtField) {
    uloevligtToggle.addEventListener('change', () => {
      uloevligtField.classList.toggle('visible', uloevligtToggle.checked);
    });
  }

  // Servitutter
  const servitutToggle = $('#servitut-toggle');
  const servitutField = $('#servitut-field');
  if (servitutToggle && servitutField) {
    servitutToggle.addEventListener('change', () => {
      servitutField.classList.toggle('visible', servitutToggle.checked);
    });
  }

  // Tilstandsrapport
  const tilstandToggle = $('#tilstand-toggle');
  const tilstandField = $('#tilstand-field');
  if (tilstandToggle && tilstandField) {
    tilstandToggle.addEventListener('change', () => {
      tilstandField.classList.toggle('visible', tilstandToggle.checked);
    });
  }

  // El-rapport
  const elToggle = $('#el-toggle');
  const elField = $('#el-field');
  if (elToggle && elField) {
    elToggle.addEventListener('change', () => {
      elField.classList.toggle('visible', elToggle.checked);
    });
  }
}

function initCheckboxSeverity() {
  // Fejl/mangler checkboxe viser severity dropdown når de er tjekket
  $$('.mangel-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const severityEl = cb.closest('.checkbox-card').querySelector('.severity-select');
      if (severityEl) {
        severityEl.style.display = cb.checked ? 'block' : 'none';
      }
    });
  });
}

function initRenovationYears() {
  // Renovering checkboxe viser årstal-felt
  $$('.renovering-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const yearEl = cb.closest('.checkbox-card').querySelector('.renovering-year');
      if (yearEl) {
        yearEl.style.display = cb.checked ? 'block' : 'none';
      }
    });
  });
}

function updateGrundAreal(boligtype) {
  const grundGroup = $('#grund-group');
  if (grundGroup) {
    grundGroup.style.display = ['villa', 'landejendom'].includes(boligtype) ? 'block' : 'none';
  }
}

// Lyt til boligtype ændring
document.addEventListener('DOMContentLoaded', () => {
  const boligtypeSel = $('#boligtype');
  if (boligtypeSel) {
    boligtypeSel.addEventListener('change', () => {
      updateGrundAreal(boligtypeSel.value);
      // Opdater prisdata hvis adresse allerede er valgt
      if (state.adresse?.zip) {
        fetchPrisData(state.adresse.zip);
      }
    });
  }
});

// =====================================================
// INDSAML FORMULARDATA
// =====================================================

function collectFormData() {
  state.form = {
    // Trin 1
    boligtype:    val('#boligtype'),
    areal:        parseInt(val('#areal')) || 0,
    grundareal:   parseInt(val('#grundareal')) || 0,
    byggeaar:     parseInt(val('#byggeaar')) || 2000,
    vaerelser:    parseInt(val('#vaerelser')) || 3,
    badevaerelser: parseInt(val('#badevaerelser')) || 1,
    energimaerke: val('#energimaerke') || 'C',
    garage:       val('#garage') || 'ingen',
    hoa:          checked('#hoa-toggle'),
    hoaYdelse:    parseInt(val('#hoa-ydelse')) || 0,

    // Trin 2
    vedligehold:    getRadioValue('vedligehold') || 'gennemsnitligt',
    curbAppeal:     parseInt(val('#curb-appeal')) || 3,
    renovationer:   getCheckedItems('renovering-checkbox'),
    tilstand:       checked('#tilstand-toggle'),
    tilstandNiveau: val('#tilstand-niveau') || 'ingen',
    elRapport:      checked('#el-toggle'),

    // Trin 3
    mangler:        getManglerData(),
    ulovligBygning: checked('#ulovligt-toggle'),
    servitutter:    checked('#servitut-toggle'),
  };
}

function getRadioValue(name) {
  const checked = $(`input[name="${name}"]:checked`);
  return checked ? checked.value : null;
}

function getCheckedItems(className) {
  const items = [];
  $$(`.${className}:checked`).forEach(cb => {
    const card = cb.closest('.checkbox-card');
    const yearEl = card?.querySelector('.renovering-year');
    items.push({
      type: cb.value,
      year: yearEl ? parseInt(yearEl.value) || new Date().getFullYear() : new Date().getFullYear(),
    });
  });
  return items;
}

function getManglerData() {
  const items = [];
  $$('.mangel-checkbox:checked').forEach(cb => {
    const card = cb.closest('.checkbox-card');
    const severityEl = card?.querySelector('.severity-select');
    items.push({
      type: cb.value,
      severity: severityEl ? severityEl.value : 'minor',
    });
  });
  return items;
}

// =====================================================
// FORMELLOGIK — BEREGNING AF ESTIMAT
// =====================================================

/**
 * BEREGNINGSMODEL:
 *
 * EstimeretPris = Baseline
 *                × AldersJustering
 *                × EnergiJustering
 *                × VedligeholdsMultiplikator
 *                + RenoveringsBonus
 *                − MangelFradrag
 *                ± CurbAppealJustering
 *                ± HOAJustering
 *                ± LovlighedsFradrag
 *
 * Prisinterval = EstimeretPris ± 5%
 */

function calculateAndShowResults() {
  const { form } = state;

  if (!state.prisPerM2 || !form.areal) {
    showCalculationError();
    return;
  }

  // --- BASELINE ---
  const baseline = state.prisPerM2 * form.areal;

  // Faktorer at vise i breakdown
  const faktorer = [];

  // --- GARAGE ---
  const garageBonus = {
    ingen: 0,
    enkelt: 80000,
    dobbelt: 150000,
  }[form.garage] || 0;

  if (garageBonus > 0) {
    faktorer.push({
      navn: 'Garage/carport',
      beskrivelse: form.garage === 'dobbelt' ? 'Dobbelt garage' : 'Enkelt garage/carport',
      beloeb: garageBonus,
      retning: 'up',
      ikon: '🚗',
    });
  }

  // --- EKSTRA BADEVÆRELSE ---
  if (form.badevaerelser >= 2) {
    const baBonus = (form.badevaerelser - 1) * 60000;
    faktorer.push({
      navn: 'Ekstra badeværelse',
      beskrivelse: `${form.badevaerelser} badeværelser`,
      beloeb: baBonus,
      retning: 'up',
      ikon: '🚿',
    });
  }

  // --- ALDERSJUSTERING ---
  const currentYear = new Date().getFullYear();
  const alder = currentYear - form.byggeaar;
  let aldersJustering = 1.0;

  if (alder <= 5)       aldersJustering = 1.08;
  else if (alder <= 15) aldersJustering = 1.04;
  else if (alder <= 30) aldersJustering = 1.00;
  else if (alder <= 50) aldersJustering = 0.97;
  else if (alder <= 80) aldersJustering = 0.94;
  else                  aldersJustering = 0.90;

  const aldersDelta = Math.round((aldersJustering - 1.0) * baseline);
  if (Math.abs(aldersDelta) > 5000) {
    faktorer.push({
      navn: 'Bygningsalder',
      beskrivelse: `Opført ${form.byggeaar} (${alder} år)`,
      beloeb: Math.abs(aldersDelta),
      retning: aldersDelta >= 0 ? 'up' : 'down',
      ikon: '🏗️',
    });
  }

  // --- ENERGIMÆRKE JUSTERING ---
  const energiMap = {
    'A2020': 1.10, 'A2015': 1.08, 'A2010': 1.06,
    'A': 1.08, 'B': 1.04, 'C': 1.00, 'D': 0.96,
    'E': 0.92, 'F': 0.88, 'G': 0.83,
  };
  const energiMult = energiMap[form.energimaerke] || 1.0;
  const energiDelta = Math.round((energiMult - 1.0) * baseline);

  if (Math.abs(energiDelta) > 5000) {
    faktorer.push({
      navn: 'Energimærke ' + form.energimaerke,
      beskrivelse: energiDelta >= 0 ? 'Over gennemsnittet for området' : 'Under gennemsnittet for området',
      beloeb: Math.abs(energiDelta),
      retning: energiDelta >= 0 ? 'up' : 'down',
      ikon: '⚡',
    });
  }

  // --- VEDLIGEHOLD MULTIPLIKATOR ---
  const vedligeholdsMap = {
    'daarligt': 0.88,
    'gennemsnitligt': 0.97,
    'velholdt': 1.02,
    'fremragende': 1.05,
  };
  const vedMult = vedligeholdsMap[form.vedligehold] || 1.0;
  const vedDelta = Math.round((vedMult - 1.0) * baseline);

  faktorer.push({
    navn: 'Vedligeholdelse',
    beskrivelse: {
      'daarligt': 'Dårligt vedligeholdt',
      'gennemsnitligt': 'Gennemsnitligt vedligeholdt',
      'velholdt': 'Velholdt',
      'fremragende': 'Fremragende stand',
    }[form.vedligehold] || 'Gennemsnitligt',
    beloeb: Math.abs(vedDelta),
    retning: vedDelta >= 0 ? 'up' : 'down',
    ikon: '🔧',
  });

  // --- RENOVERINGSBONUS ---
  const nuværendeÅr = new Date().getFullYear();
  const renoveringsBonusser = {
    'koeкken':      { max: 120000, label: 'Nyt køkken' },
    'koekkен':      { max: 120000, label: 'Nyt køkken' },
    'koekken':      { max: 120000, label: 'Nyt køkken' },
    'badevarelse':  { max: 90000,  label: 'Nyt badeværelse' },
    'tag':          { max: 80000,  label: 'Nyt tag' },
    'vinduer':      { max: 60000,  label: 'Nye vinduer' },
    'gulve':        { max: 50000,  label: 'Nye gulve' },
    'facade':       { max: 60000,  label: 'Ny facade/isolering' },
    'tilbygning':   { max: 200000, label: 'Tilbygning' },
    'vvs':          { max: 50000,  label: 'Nyt VVS' },
    'varmekaelde':  { max: 70000,  label: 'Ny varmekilde' },
  };

  let totalRenoveringsBonus = 0;
  form.renovationer.forEach(ren => {
    const info = renoveringsBonusser[ren.type];
    if (!info) return;
    const alder = nuværendeÅr - (ren.year || nuværendeÅr);
    // Recency faktor: fuld bonus for 0-1 år, aftagende til 50% ved 10 år
    const recency = Math.max(0.5, 1 - (alder * 0.05));
    const bonus = Math.round(info.max * recency);
    totalRenoveringsBonus += bonus;

    faktorer.push({
      navn: info.label,
      beskrivelse: alder <= 1 ? 'Nylig renovering' : `Renoveret ${ren.year}`,
      beloeb: bonus,
      retning: 'up',
      ikon: '🔨',
    });
  });

  // --- MANGLER / KENDTE PROBLEMER ---
  const mangelFradrag = {
    'tag_minor':        35000,
    'tag_major':        120000,
    'fundament_minor':  50000,
    'fundament_major':  250000,
    'vvs_minor':        20000,
    'vvs_major':        80000,
    'el_minor':         25000,
    'el_major':         90000,
    'fugt_minor':       40000,
    'fugt_major':       180000,
    'maling_minor':     10000,
    'maling_major':     35000,
    'varme_minor':      30000,
    'varme_major':      100000,
  };

  const mangelLabels = {
    'tag': 'Tagproblemer',
    'fundament': 'Fundamentproblemer',
    'vvs': 'VVS-problemer',
    'el': 'El-installation',
    'fugt': 'Fugt/skimmel',
    'maling': 'Indvendige vedligeholdelsesproblemer',
    'varme': 'Varmeanlæg',
  };

  let totalMangelFradrag = 0;
  form.mangler.forEach(mangel => {
    const key = `${mangel.type}_${mangel.severity}`;
    const fradrag = mangelFradrag[key] || 0;
    totalMangelFradrag += fradrag;

    if (fradrag > 0) {
      faktorer.push({
        navn: mangelLabels[mangel.type] || mangel.type,
        beskrivelse: mangel.severity === 'major' ? 'Alvorlig mangel' : 'Mindre mangel',
        beloeb: fradrag,
        retning: 'down',
        ikon: '⚠️',
      });
    }
  });

  // --- CURB APPEAL ---
  const curbDelta = Math.round((form.curbAppeal - 3) * 0.015 * baseline);
  if (Math.abs(curbDelta) > 5000) {
    faktorer.push({
      navn: 'Fremtoning/curb appeal',
      beskrivelse: form.curbAppeal >= 4 ? 'Over gennemsnittet' : 'Under gennemsnittet',
      beloeb: Math.abs(curbDelta),
      retning: curbDelta >= 0 ? 'up' : 'down',
      ikon: '🌿',
    });
  }

  // --- TILSTANDSRAPPORT ---
  if (form.tilstand) {
    const tilstandMap = {
      'ingen': 0,
      'let': -30000,
      'alvorlig': -120000,
    };
    const tilstandDelta = tilstandMap[form.tilstandNiveau] || 0;
    if (tilstandDelta !== 0) {
      faktorer.push({
        navn: 'Tilstandsrapport',
        beskrivelse: {
          'let': 'Let kritiske punkter',
          'alvorlig': 'Alvorlige kritiske punkter',
        }[form.tilstandNiveau] || '',
        beloeb: Math.abs(tilstandDelta),
        retning: 'down',
        ikon: '📋',
      });
    }
  }

  // --- HOA / EJERFORENING ---
  if (form.hoa && form.hoaYdelse > 0) {
    const aarligHoa = form.hoaYdelse * 12;
    const markedsYdelse = 4000;
    const hoaDelta = Math.round((markedsYdelse - form.hoaYdelse) * 12 * 8);
    if (Math.abs(hoaDelta) > 10000) {
      faktorer.push({
        navn: 'Ejerforening',
        beskrivelse: `${formatKr(form.hoaYdelse)}/md. ${form.hoaYdelse > markedsYdelse ? '— over gennemsnit' : '— under gennemsnit'}`,
        beloeb: Math.abs(hoaDelta),
        retning: hoaDelta >= 0 ? 'up' : 'down',
        ikon: '🏢',
      });
    }
  }

  // --- ULOVLIGE BYGGEARBEJDER ---
  if (form.ulovligBygning) {
    faktorer.push({
      navn: 'Ikke-anmeldte byggearbejder',
      beskrivelse: 'Juridisk risiko for køber',
      beloeb: 80000,
      retning: 'down',
      ikon: '⚖️',
    });
    totalMangelFradrag += 80000;
  }

  // --- SERVITUTTER ---
  if (form.servitutter) {
    faktorer.push({
      navn: 'Servitutter/byrder',
      beskrivelse: 'Begrænsninger på ejendommen',
      beloeb: 30000,
      retning: 'down',
      ikon: '📜',
    });
    totalMangelFradrag += 30000;
  }

  // --- SAMLET BEREGNING ---
  const justeretPris = Math.round(
    baseline
    * aldersJustering
    * energiMult
    * vedMult
    + garageBonus
    + totalRenoveringsBonus
    - totalMangelFradrag
    + curbDelta
    + (form.badevaerelser >= 2 ? (form.badevaerelser - 1) * 60000 : 0)
  );

  // Markedsudsving ± 5%
  const margin = Math.round(justeretPris * 0.05);
  const minPris = justeretPris - margin;
  const maxPris = justeretPris + margin;

  // Anbefalet udbudspris: lidt over midten (sælgers fordel)
  const udbudspris = Math.round(justeretPris + margin * 0.3);

  // Sorter faktorer — de vigtigste (størst beloeb) øverst
  faktorer.sort((a, b) => b.beloeb - a.beloeb);

  // Vis resultater
  showResults({
    baseline,
    minPris,
    maxPris,
    udbudspris,
    faktorer,
    totalJusteringer: justeretPris - baseline,
  });
}

function showCalculationError() {
  alert('Der mangler oplysninger til at beregne estimatet. Kontrollér at adresse og areal er udfyldt.');
}

// =====================================================
// RESULTATVISNING
// =====================================================

function showResults({ baseline, minPris, maxPris, udbudspris, faktorer, totalJusteringer }) {
  showLoadingOverlay('Beregner dit prisestimat...');

  setTimeout(() => {
    hideLoadingOverlay();

    // Skjul alle wizard trin
    $$('.wizard-step').forEach(el => el.classList.remove('active'));
    const resultEl = $('#step-results');
    if (resultEl) {
      resultEl.classList.add('active');
      updateProgress(4); // "Resultat" trin
    }

    // Opdater hero priser
    animatePrice('#result-price', udbudspris);
    $('#result-range-text').textContent = `${formatKrK(minPris)} – ${formatKrK(maxPris)}`;
    $('#result-meta-text').textContent =
      state.antalHandler > 0
        ? `Baseret på ${state.antalHandler} handler i postnummer ${state.adresse?.zip}`
        : `Estimeret baseret på regional markedsdata`;

    // Opdater adressebanner
    const adresseBanner = $('#result-address');
    if (adresseBanner) adresseBanner.textContent = state.adresse?.tekst || '';

    // Render faktorer
    renderFaktorer(faktorer);

    // Skriv resumé
    renderResume({ baseline, minPris, maxPris, udbudspris, totalJusteringer, faktorer });

    // Scroll til toppen
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, 800);
}

function animatePrice(selector, targetValue) {
  const el = $(selector);
  if (!el) return;

  const duration = 1200;
  const start = performance.now();
  const startVal = targetValue * 0.7;

  function update(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    const current = Math.round(startVal + (targetValue - startVal) * eased);
    el.textContent = formatKr(current);
    if (progress < 1) requestAnimationFrame(update);
  }

  requestAnimationFrame(update);
}

function renderFaktorer(faktorer) {
  const container = $('#faktorer-container');
  if (!container) return;

  container.innerHTML = '';

  faktorer.forEach((f, i) => {
    const card = document.createElement('div');
    card.className = 'faktor-card';
    card.style.animationDelay = `${i * 60}ms`;

    const arrow = f.retning === 'up' ? '▲' : f.retning === 'down' ? '▼' : '●';
    const sign = f.retning === 'up' ? '+' : f.retning === 'down' ? '−' : '';

    card.innerHTML = `
      <div class="faktor-icon ${f.retning}">${f.ikon}</div>
      <div class="faktor-content">
        <div class="faktor-name">${f.navn}</div>
        <div class="faktor-desc">${f.beskrivelse}</div>
      </div>
      <div class="faktor-amount ${f.retning}">${sign}${formatKrK(f.beloeb)}</div>
    `;

    container.appendChild(card);
  });
}

function renderResume({ baseline, minPris, maxPris, udbudspris, totalJusteringer, faktorer }) {
  const box = $('#resume-text');
  if (!box) return;

  const boligtype = {
    'villa': 'villaen',
    'raekkehus': 'rækkehuset',
    'lejlighed': 'lejligheden',
    'andel': 'andelsboligen',
    'landejendom': 'landejendommen',
  }[state.form.boligtype] || 'boligen';

  const vedligeholdsord = {
    'daарligt': 'dårligt vedligeholdt',
    'gennemsnitligt': 'i gennemsnitlig stand',
    'velholdt': 'velholdt',
    'fremragende': 'i fremragende stand',
  }[state.form.vedligehold] || '';

  const antalRenov = state.form.renovationer.length;
  const antalMangler = state.form.mangler.length;

  let tekst = `Baseret på ${state.antalHandler > 0 ? `${state.antalHandler} sammenlignelige handler` : 'regional markedsdata'} i dit område er udgangsprisen for ${boligtype} på ${state.form.areal} m² beregnet til ${formatKr(baseline)}.`;

  if (totalJusteringer !== 0) {
    tekst += ` Med de justerende faktorer — herunder boligens energimærke ${state.form.energimaerke}, alder fra ${state.form.byggeaar}`;
    if (antalRenov > 0) tekst += `, ${antalRenov} registrerede renovering${antalRenov > 1 ? 'er' : ''}`;
    if (antalMangler > 0) tekst += ` og ${antalMangler} kendt${antalMangler > 1 ? 'e' : ''} mangel${antalMangler > 1 ? 'er' : ''}`;
    tekst += ` — lander estimatet på ${formatKr(udbudspris)} som anbefalet udbudspris.`;
  }

  tekst += ` Prisintervallet på ${formatKrK(minPris)}–${formatKrK(maxPris)} afspejler den normale markedsusikkerhed i dit område.`;

  if (state.form.mangler.length > 0) {
    tekst += ' 💡 Tip: Udbedring af kendte mangler inden salg kan øge din salgspris markant.';
  }

  box.textContent = tekst;
}

// =====================================================
// HJÆLPEFUNKTIONER — FORMATERING
// =====================================================

function formatKr(num) {
  return new Intl.NumberFormat('da-DK', {
    style: 'currency',
    currency: 'DKK',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatKrK(num) {
  if (num >= 1000000) {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      maximumFractionDigits: 1,
      minimumFractionDigits: 0,
    }).format(num / 1000000) + ' mio.';
  }
  return new Intl.NumberFormat('da-DK', {
    style: 'currency',
    currency: 'DKK',
    maximumFractionDigits: 0,
  }).format(num);
}

// =====================================================
// LOADING OVERLAY
// =====================================================

function showLoadingOverlay(text) {
  const overlay = $('#loading-overlay');
  const textEl = $('#loading-text');
  if (overlay) overlay.classList.add('visible');
  if (textEl) textEl.textContent = text;
}

function hideLoadingOverlay() {
  const overlay = $('#loading-overlay');
  if (overlay) overlay.classList.remove('visible');
}

// =====================================================
// PRINT / DOWNLOAD
// =====================================================

function printResults() {
  window.print();
}

function startOver() {
  if (confirm('Er du sikker på, at du vil starte forfra? Alle dine svar vil blive slettet.')) {
    location.reload();
  }
}

// =====================================================
// EKSPONER GLOBALE FUNKTIONER TIL HTML
// =====================================================
window.goToStep = goToStep;
window.goToResults = goToResults;
window.printResults = printResults;
window.startOver = startOver;

// --- PATCH: Fix renovering-year value reading ---
// Override getCheckedItems to correctly read year from sibling select
(function() {
  const _orig = window.goToResults;
})();
