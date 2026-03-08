'use strict';
/* ============================================================
   ADMIN PANEL — Slot and booking management
   ============================================================ */

let _supabase = null;
let activeTab = 'slots';

function getSupabase() {
  if (!_supabase) {
    _supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _supabase;
}

// ============================================================
// AUTH GATE
// ============================================================
function initAuth() {
  const gate    = document.getElementById('authGate');
  const panel   = document.getElementById('adminPanel');
  const pwInput = document.getElementById('adminPw');
  const pwForm  = document.getElementById('pwForm');
  const pwError = document.getElementById('pwError');

  // Check session
  if (sessionStorage.getItem('pt-admin') === 'true') {
    gate.style.display  = 'none';
    panel.style.display = 'block';
    initAdmin();
    return;
  }

  pwForm.addEventListener('submit', e => {
    e.preventDefault();
    if (pwInput.value === ADMIN_PASSWORD) {
      sessionStorage.setItem('pt-admin', 'true');
      gate.style.display  = 'none';
      panel.style.display = 'block';
      initAdmin();
    } else {
      pwError.textContent = 'Incorrect password.';
      pwInput.value = '';
    }
  });
}

function initAdmin() {
  initTabs();
  initAddSlot();
  loadSlots();
  loadBookings();
}

// ============================================================
// TABS
// ============================================================
function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      activeTab = tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === tab));
    });
  });
}

// ============================================================
// ADD SLOT
// ============================================================
function initAddSlot() {
  const form = document.getElementById('addSlotForm');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const dateVal = document.getElementById('slotDate').value;
    const timeVal = document.getElementById('slotTime').value;
    if (!dateVal || !timeVal) return;

    // Combine into ISO datetime using Malaysia timezone offset (+08:00)
    const dtString = `${dateVal}T${timeVal}:00+08:00`;
    const dt       = new Date(dtString);

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Adding…';

    try {
      const { error } = await getSupabase()
        .from('slots')
        .insert({ slot_datetime: dt.toISOString(), is_open: true, is_booked: false });

      if (error) throw error;

      showToast('Slot added and set to open.', 'success');
      form.reset();
      loadSlots();
    } catch (err) {
      showToast('Error: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Add Slot';
    }
  });
}

// ============================================================
// LOAD & RENDER SLOTS
// ============================================================
async function loadSlots() {
  const tbody = document.getElementById('slotsTableBody');
  tbody.innerHTML = `<tr><td colspan="5" class="table-loading">Loading…</td></tr>`;

  try {
    const { data: slots, error } = await getSupabase()
      .from('slots')
      .select('id, slot_datetime, is_open, is_booked')
      .order('slot_datetime', { ascending: true });

    if (error) throw error;

    if (!slots || slots.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="table-empty">No slots yet. Add one above.</td></tr>`;
      return;
    }

    const tz      = 'Asia/Kuala_Lumpur';
    const dtFmt   = new Intl.DateTimeFormat('en-MY', {
      weekday: 'short', day: 'numeric', month: 'short',
      hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz
    });

    tbody.innerHTML = slots.map(s => {
      const label     = dtFmt.format(new Date(s.slot_datetime));
      const statusCls = s.is_booked ? 'badge-booked' : (s.is_open ? 'badge-open' : 'badge-closed');
      const statusTxt = s.is_booked ? 'Booked' : (s.is_open ? 'Open' : 'Closed');
      const toggleTxt = s.is_open ? 'Close' : 'Open';
      const toggleCls = s.is_open ? 'btn-sm btn-close' : 'btn-sm btn-open';

      return `
        <tr data-slot-id="${s.id}">
          <td>${label}</td>
          <td><span class="badge ${statusCls}">${statusTxt}</span></td>
          <td>
            ${!s.is_booked
              ? `<button class="${toggleCls}" onclick="toggleSlot('${s.id}', ${s.is_open})">${toggleTxt}</button>`
              : '—'
            }
          </td>
          <td>
            ${!s.is_booked
              ? `<button class="btn-sm btn-delete" onclick="deleteSlot('${s.id}')">Delete</button>`
              : '—'
            }
          </td>
        </tr>`;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="table-error">Error loading slots: ${err.message}</td></tr>`;
  }
}

// ============================================================
// TOGGLE SLOT OPEN/CLOSED
// ============================================================
async function toggleSlot(id, currentlyOpen) {
  try {
    const { error } = await getSupabase()
      .from('slots')
      .update({ is_open: !currentlyOpen })
      .eq('id', id);
    if (error) throw error;
    showToast(`Slot ${currentlyOpen ? 'closed' : 'opened'}.`, 'success');
    loadSlots();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

// ============================================================
// DELETE SLOT
// ============================================================
async function deleteSlot(id) {
  if (!confirm('Delete this slot? This cannot be undone.')) return;
  try {
    const { error } = await getSupabase()
      .from('slots')
      .delete()
      .eq('id', id);
    if (error) throw error;
    showToast('Slot deleted.', 'success');
    loadSlots();
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

// ============================================================
// LOAD & RENDER BOOKINGS
// ============================================================
async function loadBookings() {
  const tbody = document.getElementById('bookingsTableBody');
  tbody.innerHTML = `<tr><td colspan="5" class="table-loading">Loading…</td></tr>`;

  try {
    const { data: bookings, error } = await getSupabase()
      .from('bookings')
      .select(`id, name, whatsapp, goal, created_at, slot:slots(slot_datetime)`)
      .order('created_at', { ascending: false });

    if (error) throw error;

    if (!bookings || bookings.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="table-empty">No bookings yet.</td></tr>`;
      return;
    }

    const tz    = 'Asia/Kuala_Lumpur';
    const dtFmt = new Intl.DateTimeFormat('en-MY', {
      weekday: 'short', day: 'numeric', month: 'short',
      hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz
    });
    const dateFmt = new Intl.DateTimeFormat('en-MY', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz
    });

    tbody.innerHTML = bookings.map(b => {
      const slotLabel = b.slot ? dtFmt.format(new Date(b.slot.slot_datetime)) : '—';
      const bookedAt  = dateFmt.format(new Date(b.created_at));
      return `
        <tr>
          <td><strong>${escHtml(b.name)}</strong></td>
          <td><a href="https://wa.me/${b.whatsapp.replace(/\D/g,'')}" target="_blank">${escHtml(b.whatsapp)}</a></td>
          <td>${escHtml(b.goal)}</td>
          <td>${slotLabel}</td>
          <td class="text-muted">${bookedAt}</td>
        </tr>`;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="table-error">Error: ${err.message}</td></tr>`;
  }
}

// ============================================================
// TOAST NOTIFICATION
// ============================================================
function showToast(msg, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => { toast.classList.add('toast-show'); }, 10);
  setTimeout(() => {
    toast.classList.remove('toast-show');
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ============================================================
// UTILS
// ============================================================
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================
// INIT
// ============================================================
document.addEventListener('DOMContentLoaded', initAuth);
