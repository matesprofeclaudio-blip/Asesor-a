const RARITY_LABEL = { COMUN: 'Común', RARA: 'Rara', EPICA: 'Épica', LEGENDARIA: 'Legendaria' };
const RARITY_CLASS = { COMUN: 'rc-common', RARA: 'rc-rare', EPICA: 'rc-epic', LEGENDARIA: 'rc-legendary' };

const el = (id) => document.getElementById(id);
let rarityPrices = [];

function showError(message) {
  el('alertBox').innerHTML = `<div class="alert error">${message}</div>`;
}
function clearAlert() {
  el('alertBox').innerHTML = '';
}

function rarityFor(balance) {
  const sorted = [...rarityPrices].sort((a, b) => b.cost - a.cost);
  const hit = sorted.find((p) => balance >= p.cost);
  if (hit) return { label: RARITY_LABEL[hit.rarity], cls: RARITY_CLASS[hit.rarity] };
  return { label: 'Sigue juntando…', cls: 'rc-none' };
}

async function loadCourses() {
  try {
    const courses = await fetch('/api/public/courses').then((r) => r.json());
    el('courseSelect').innerHTML = '<option value="">Selecciona tu curso...</option>' +
      courses.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
  } catch (err) {
    showError('No se pudieron cargar los cursos. Intenta recargar la página.');
  }
}

async function loadRarityPrices() {
  try {
    rarityPrices = await fetch('/api/public/rarity-prices').then((r) => r.json());
    const sorted = [...rarityPrices].sort((a, b) => a.cost - b.cost);
    el('priceGrid').innerHTML = sorted
      .map((p) => `<div class="redeem-btn ${RARITY_CLASS[p.rarity]}"><span>${RARITY_LABEL[p.rarity]}</span><span class="cost">Ð${p.cost}</span></div>`)
      .join('');
  } catch (err) {
    // informativo, no bloqueante
  }
}

el('courseSelect').addEventListener('change', async () => {
  el('result').classList.add('hidden');
  clearAlert();
  const courseId = el('courseSelect').value;
  if (!courseId) {
    el('studentSelect').disabled = true;
    el('studentSelect').innerHTML = '<option value="">Primero elige un curso...</option>';
    return;
  }
  try {
    const students = await fetch(`/api/public/courses/${courseId}/students`).then((r) => r.json());
    el('studentSelect').disabled = false;
    el('studentSelect').innerHTML = '<option value="">Selecciona tu nombre...</option>' +
      students.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  } catch (err) {
    showError('No se pudieron cargar los alumnos de este curso.');
  }
});

el('studentSelect').addEventListener('change', async () => {
  clearAlert();
  const studentId = el('studentSelect').value;
  if (!studentId) {
    el('result').classList.add('hidden');
    return;
  }
  try {
    const student = await fetch(`/api/public/students/${studentId}`).then((r) => r.json());
    renderStudent(student);
  } catch (err) {
    showError('No se pudo cargar la información del alumno.');
  }
});

function renderStudent(student) {
  el('result').classList.remove('hidden');
  el('studentName').textContent = student.name;
  el('studentCourse').textContent = student.course.name;
  el('balanceAmount').textContent = student.balance;
  const rar = rarityFor(student.balance);
  el('rarityChip').innerHTML = `<span class="rarity-chip ${rar.cls}">${rar.label}</span>`;

  const cardGrid = el('cardGrid');
  if (student.redeemedCards.length === 0) {
    cardGrid.innerHTML = '<div class="empty">Aún no has canjeado ninguna carta.</div>';
  } else {
    cardGrid.innerHTML = student.redeemedCards
      .map((c) => `
      <div class="scard static">
        <div class="rarity-chip ${RARITY_CLASS[c.rarity]}">${RARITY_LABEL[c.rarity]}</div>
        <div class="sbal" style="font-size:20px; margin-top:8px;">Ð${c.cost}</div>
        <div style="font-size:11.5px; color:var(--ink-soft); margin-top:6px;">${new Date(c.redeemedAt).toLocaleDateString('es-CL')}</div>
      </div>`)
      .join('');
  }

  const ledgerWrap = el('ledgerWrap');
  if (student.transactions.length === 0) {
    ledgerWrap.innerHTML = '<div class="ledger-empty">Todavía no hay movimientos.</div>';
    return;
  }
  const sorted = student.transactions.slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  let running = 0;
  const rows = sorted.map((t) => {
    const monto = t.type === 'GANANCIA' ? t.amount : -t.amount;
    running += monto;
    return { t, monto, running };
  });
  rows.reverse();
  const rowsHtml = rows
    .map(({ t, monto, running }) => {
      const fecha = new Date(t.createdAt).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const cls = monto >= 0 ? 'mplus' : 'mminus';
      const sign = monto >= 0 ? '+' : '';
      const motivo = t.type === 'GANANCIA'
        ? (t.reason || 'Dracmas otorgadas')
        : `Canjeó carta ${RARITY_LABEL[t.rarity]} (Ð${t.amount})`;
      return `<tr><td>${fecha}</td><td>${motivo}</td><td class="${cls}">${sign}${monto}</td><td>Ð${running}</td></tr>`;
    })
    .join('');
  ledgerWrap.innerHTML = `<table class="ledger"><tr><th>Fecha</th><th>Motivo</th><th>Monto</th><th>Saldo</th></tr>${rowsHtml}</table>`;
}

loadCourses();
loadRarityPrices();
