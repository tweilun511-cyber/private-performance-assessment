'use strict';
/* ============================================================
   MAIN APP — Landing page logic
   ============================================================ */

let _supabase = null;
let selectedSlotId = null;
let selectedSlotLabel = null;

// ============================================================
// SUPABASE CLIENT
// ============================================================
function getSupabase() {
  if (!_supabase) {
    _supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _supabase;
}

// ============================================================
// THEME TOGGLE
// ============================================================
function initTheme() {
  const html   = document.documentElement;
  const btn    = document.getElementById('themeToggle');
  const icon   = document.getElementById('themeIcon');
  const lbl    = document.getElementById('themeLabel');

  const saved = localStorage.getItem('pt-theme') || 'dark';
  html.dataset.theme = saved;
  updateThemeUI(saved, icon, lbl);

  btn.addEventListener('click', () => {
    const next = html.dataset.theme === 'dark' ? 'light' : 'dark';
    html.dataset.theme = next;
    localStorage.setItem('pt-theme', next);
    updateThemeUI(next, icon, lbl);
  });
}

function updateThemeUI(theme, icon, lbl) {
  if (theme === 'dark') {
    lbl.textContent = 'Light';
    icon.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="5"/>
        <line x1="12" y1="1" x2="12" y2="3"/>
        <line x1="12" y1="21" x2="12" y2="23"/>
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
        <line x1="1" y1="12" x2="3" y2="12"/>
        <line x1="21" y1="12" x2="23" y2="12"/>
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
      </svg>`;
  } else {
    lbl.textContent = 'Dark';
    icon.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
      </svg>`;
  }
}

// ============================================================
// LOAD & RENDER SLOTS
// ============================================================
async function loadSlots() {
  const container = document.getElementById('slotsContainer');
  container.innerHTML = `<div class="slots-loading"><span class="spinner"></span>Loading available slots…</div>`;

  try {
    const now        = new Date();
    const minTime    = new Date(now.getTime() + 24 * 60 * 60 * 1000);     // +24 h
    const maxTime    = new Date(now.getTime() + 7  * 24 * 60 * 60 * 1000); // +7 days

    const { data: slots, error } = await getSupabase()
      .from('slots')
      .select('id, slot_datetime')
      .eq('is_open',   true)
      .eq('is_booked', false)
      .gte('slot_datetime', minTime.toISOString())
      .lte('slot_datetime', maxTime.toISOString())
      .order('slot_datetime', { ascending: true });

    if (error) throw error;

    if (!slots || slots.length === 0) {
      container.innerHTML = `
        <div class="no-slots-message">
          <p>No slots open right now. Check back soon — new slots are added weekly.</p>
        </div>`;
      return;
    }

    renderSlots(slots, container);

  } catch (err) {
    console.error('loadSlots error:', err);
    container.innerHTML = `
      <div class="no-slots-message">
        <p>Could not load slots. Please refresh the page.</p>
      </div>`;
  }
}

function renderSlots(slots, container) {
  const tz = 'Asia/Kuala_Lumpur';

  const dayFmt  = new Intl.DateTimeFormat('en-MY', { weekday: 'long',  day: 'numeric', month: 'short', timeZone: tz });
  const timeFmt = new Intl.DateTimeFormat('en-MY', { hour: 'numeric',  minute: '2-digit', hour12: true, timeZone: tz });
  const keyFmt  = new Intl.DateTimeFormat('en-CA', { year: 'numeric',  month: '2-digit', day: '2-digit', timeZone: tz });

  // Group by calendar day
  const grouped = new Map();
  for (const slot of slots) {
    const dt      = new Date(slot.slot_datetime);
    const key     = keyFmt.format(dt);
    const dayLabel = dayFmt.format(dt);
    const timeLabel = timeFmt.format(dt).replace(' AM',' AM').replace(' PM',' PM');
    if (!grouped.has(key)) grouped.set(key, { dayLabel, slots: [] });
    grouped.get(key).slots.push({ id: slot.id, timeLabel, fullLabel: `${dayLabel} · ${timeLabel}` });
  }

  let html = '';
  for (const [, day] of grouped) {
    const btns = day.slots.map(s =>
      `<button class="slot-btn"
         data-slot-id="${s.id}"
         data-label="${s.fullLabel}">${s.timeLabel}</button>`
    ).join('');
    html += `
      <div class="slots-day-group">
        <div class="slots-day-label">${day.dayLabel}</div>
        <div class="slots-times">${btns}</div>
      </div>`;
  }

  container.innerHTML = html;

  container.querySelectorAll('.slot-btn').forEach(btn => {
    btn.addEventListener('click', () => handleSlotSelect(btn));
  });
}

function handleSlotSelect(btn) {
  document.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('selected'));
  btn.classList.add('selected');

  selectedSlotId    = btn.dataset.slotId;
  selectedSlotLabel = btn.dataset.label;

  document.getElementById('selectedSlotText').textContent = selectedSlotLabel;

  const formSection = document.getElementById('bookingForm');
  formSection.style.display = 'block';

  setTimeout(() => {
    formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 80);
}

// ============================================================
// BOOKING FORM
// ============================================================
function initBookingForm() {
  document.getElementById('assessmentForm').addEventListener('submit', async e => {
    e.preventDefault();
    await submitBooking();
  });

  document.getElementById('changeSlotBtn').addEventListener('click', () => {
    document.getElementById('bookingForm').style.display = 'none';
    document.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('selected'));
    selectedSlotId = selectedSlotLabel = null;
    document.getElementById('booking').scrollIntoView({ behavior: 'smooth' });
  });
}

async function submitBooking() {
  const btn      = document.getElementById('submitBtn');
  const errEl    = document.getElementById('formError');
  const name     = document.getElementById('fname').value.trim();
  const whatsapp = document.getElementById('whatsapp').value.trim();
  const goal     = document.getElementById('goal').value.trim();

  errEl.textContent = '';

  if (!selectedSlotId) {
    errEl.textContent = 'Please select a slot first.';
    return;
  }
  if (!name || !whatsapp || !goal) {
    errEl.textContent = 'Please fill in all fields.';
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>Confirming…`;

  try {
    const { data, error } = await getSupabase().rpc('book_slot', {
      p_slot_id: selectedSlotId,
      p_name:    name,
      p_whatsapp: whatsapp,
      p_goal:    goal
    });

    if (error) throw error;
    if (!data || !data.success) throw new Error(data?.error || 'This slot is no longer available. Please choose another.');

    showConfirmation();

  } catch (err) {
    console.error('booking error:', err);
    errEl.textContent = err.message || 'Something went wrong. Please try again.';
    btn.disabled = false;
    btn.textContent = 'Confirm Assessment Slot';
  }
}

function showConfirmation() {
  // Hide booking + form sections
  document.getElementById('booking').style.display   = 'none';
  document.getElementById('bookingForm').style.display = 'none';

  const conf = document.getElementById('confirmation');
  conf.classList.add('visible');
  conf.scrollIntoView({ behavior: 'smooth' });
}

// ============================================================
// FAQ ACCORDION
// ============================================================
function initFAQ() {
  document.querySelectorAll('.faq-question').forEach(btn => {
    btn.addEventListener('click', () => {
      const item   = btn.closest('.faq-item');
      const isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item').forEach(i => i.classList.remove('open'));
      if (!isOpen) item.classList.add('open');
    });
  });
}

// ============================================================
// SCROLL ANIMATIONS
// ============================================================
function initScrollAnimations() {
  const els = document.querySelectorAll('.fade-up');
  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        obs.unobserve(e.target);
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
  els.forEach(el => obs.observe(el));
}

// ============================================================
// SMOOTH SCROLL FOR HERO CTA
// ============================================================
function initHeroCTA() {
  const cta = document.getElementById('heroCTA');
  if (cta) {
    cta.addEventListener('click', e => {
      e.preventDefault();
      document.getElementById('booking').scrollIntoView({ behavior: 'smooth' });
    });
  }
}

// ============================================================
// INIT
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initHeroCTA();
  loadSlots();
  initBookingForm();
  initFAQ();
  initScrollAnimations();
});
