const RARITY_LABEL = { COMUN: 'Común', RARA: 'Rara', EPICA: 'Épica', LEGENDARIA: 'Legendaria' };
const RARITY_CLASS = { COMUN: 'rc-common', RARA: 'rc-rare', EPICA: 'rc-epic', LEGENDARIA: 'rc-legendary' };

let teacher = null;
let courses = [];
let activeCourseId = null;
let students = [];
let activeStudentId = null;
let studentDetail = null;
let rarityPrices = []; // [{rarity, cost}], ascending por costo

const el = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error inesperado');
  return data;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function showDashAlert(message, type = 'error') {
  el('dashAlert').innerHTML = `<div class="alert ${type}">${message}</div>`;
  setTimeout(() => { el('dashAlert').innerHTML = ''; }, 4000);
}

/* ---- confirmaciones y avisos propios ---- */
function showConfirm(message) {
  return new Promise((resolve) => {
    el('confirmMessage').textContent = message;
    const overlay = el('confirmOverlay');
    overlay.classList.remove('hidden');
    const okBtn = el('confirmOkBtn');
    const cancelBtn = el('confirmCancelBtn');
    function cleanup(result) {
      overlay.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      resolve(result);
    }
    function onOk() { cleanup(true); }
    function onCancel() { cleanup(false); }
    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
  });
}
function showAlert(message) {
  return new Promise((resolve) => {
    el('alertMessage').textContent = message;
    const overlay = el('alertOverlay');
    overlay.classList.remove('hidden');
    const okBtn = el('alertOkBtn');
    function onOk() {
      overlay.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      resolve();
    }
    okBtn.addEventListener('click', onOk);
  });
}

/* ---- sesión ---- */
async function checkSession() {
  try {
    teacher = await api('/api/auth/me');
    await enterApp();
  } catch (err) {
    showLogin();
  }
}

function showLogin() {
  el('loginSection').classList.remove('hidden');
  el('app').classList.add('hidden');
}

async function enterApp() {
  el('loginSection').classList.add('hidden');
  el('app').classList.remove('hidden');
  el('teacherSub').textContent = `Matemáticos Legendarios · Prof. ${teacher.name}`;
  await loadRarityPrices();
  await loadCourses();
}

el('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    teacher = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: el('email').value, password: el('password').value }),
    });
    await enterApp();
  } catch (err) {
    el('loginAlert').innerHTML = `<div class="alert error">${err.message}</div>`;
  }
});

async function logout() {
  await api('/api/auth/logout', { method: 'POST' });
  teacher = null;
  showLogin();
}

/* ---- precios por rareza ---- */
async function loadRarityPrices() {
  rarityPrices = await api('/api/admin/rarity-prices');
}

function rarityFor(balance) {
  const sorted = [...rarityPrices].sort((a, b) => b.cost - a.cost);
  const hit = sorted.find((p) => balance >= p.cost);
  if (hit) return { label: RARITY_LABEL[hit.rarity], cls: RARITY_CLASS[hit.rarity] };
  return { label: 'Sigue juntando…', cls: 'rc-none' };
}

/* ---- cursos ---- */
async function loadCourses() {
  courses = await api('/api/admin/courses');
  if (!activeCourseId && courses[0]) activeCourseId = courses[0].id;
  if (activeCourseId && !courses.find((c) => c.id === activeCourseId)) {
    activeCourseId = courses[0] ? courses[0].id : null;
  }
  renderSidebar();
  await renderMain();
}

function renderSidebar() {
  const list = el('courseList');
  list.innerHTML = '';
  if (courses.length === 0) {
    list.innerHTML = '<div style="font-size:12.5px;color:#4a3f28;font-style:italic;margin-bottom:8px;">Aún no hay cursos.</div>';
  }
  courses.forEach((c) => {
    const div = document.createElement('div');
    div.className = 'course-item' + (c.id === activeCourseId ? ' active' : '');
    div.innerHTML = `<span class="name">${escapeHtml(c.name)}</span><span class="del" title="Eliminar curso">🗑</span>`;
    div.querySelector('.name').onclick = () => { activeCourseId = c.id; loadCourses(); };
    div.querySelector('.del').onclick = (e) => { e.stopPropagation(); deleteCourse(c.id); };
    list.appendChild(div);
  });
}

async function renderMain() {
  const course = courses.find((c) => c.id === activeCourseId);
  const title = el('courseTitle');
  const grid = el('studentGrid');
  const stats = el('statsBar');
  const addBtn = el('addStudentBtn');
  grid.innerHTML = '';
  stats.innerHTML = '';

  if (!course) {
    title.textContent = 'Selecciona o crea un curso';
    addBtn.classList.add('hidden');
    grid.innerHTML = '<div class="empty">Crea tu primer curso desde la barra izquierda para empezar a otorgar Dracmas.</div>';
    return;
  }
  addBtn.classList.remove('hidden');
  title.textContent = course.name;

  students = await api(`/api/admin/courses/${activeCourseId}/students`);
  const totalDracmas = students.reduce((sum, s) => sum + s.balance, 0);
  stats.innerHTML =
    `<div class="stat-chip"><b>${students.length}</b>Estudiantes</div>` +
    `<div class="stat-chip"><b>Ð${totalDracmas}</b>En circulación</div>`;

  if (students.length === 0) {
    grid.innerHTML = '<div class="empty">Este curso no tiene estudiantes todavía. Agrega el primero arriba.</div>';
    return;
  }

  students.slice().sort((a, b) => a.name.localeCompare(b.name, 'es')).forEach((s) => {
    const rar = rarityFor(s.balance);
    const card = document.createElement('div');
    card.className = 'scard';
    card.innerHTML =
      `<div class="sname">${escapeHtml(s.name)}</div>` +
      `<div class="sbal">Ð${s.balance} <small>disponibles</small></div>` +
      `<div class="rarity-chip ${rar.cls}">${rar.label}</div>`;
    card.onclick = () => openStudent(s.id);
    grid.appendChild(card);
  });
}

function openCourseModal() {
  el('newCourseName').value = '';
  el('courseOverlay').classList.remove('hidden');
}
async function createCourse() {
  const name = el('newCourseName').value.trim();
  if (!name) { await showAlert('Escribe un nombre de curso.'); return; }
  try {
    const course = await api('/api/admin/courses', { method: 'POST', body: JSON.stringify({ name }) });
    activeCourseId = course.id;
    closeModal('courseOverlay');
    await loadCourses();
  } catch (err) {
    await showAlert(err.message);
  }
}
async function deleteCourse(id) {
  const c = courses.find((c) => c.id === id);
  const ok = await showConfirm(`¿Eliminar el curso "${c.name}" y todos sus estudiantes? Esta acción no se puede deshacer.`);
  if (!ok) return;
  await api(`/api/admin/courses/${id}`, { method: 'DELETE' });
  if (activeCourseId === id) activeCourseId = null;
  await loadCourses();
}

/* ---- estudiantes ---- */
async function openAddStudent() {
  if (!activeCourseId) { await showAlert('Primero crea o selecciona un curso.'); return; }
  el('newStudentName').value = '';
  el('studentAddOverlay').classList.remove('hidden');
}
async function createStudent() {
  const name = el('newStudentName').value.trim();
  if (!name) { await showAlert('Escribe un nombre.'); return; }
  try {
    await api(`/api/admin/courses/${activeCourseId}/students`, { method: 'POST', body: JSON.stringify({ name }) });
    closeModal('studentAddOverlay');
    await renderMain();
  } catch (err) {
    await showAlert(err.message);
  }
}
async function deleteStudent() {
  const ok = await showConfirm(`¿Eliminar a "${studentDetail.name}" y todo su historial?`);
  if (!ok) return;
  await api(`/api/admin/students/${activeStudentId}`, { method: 'DELETE' });
  closeModal('studentOverlay');
  await renderMain();
}

/* ---- ficha de estudiante ---- */
async function openStudent(id) {
  activeStudentId = id;
  await renderStudentModal();
  el('studentOverlay').classList.remove('hidden');
}

async function renderStudentModal() {
  studentDetail = await api(`/api/admin/students/${activeStudentId}`);
  const bal = studentDetail.balance;
  const rar = rarityFor(bal);
  el('sm-name').textContent = studentDetail.name;
  el('sm-balance').textContent = `Ð${bal}`;
  el('sm-chip').innerHTML = `<span class="rarity-chip ${rar.cls}">${rar.label}</span>`;
  el('addMotivo').value = '';
  el('addAmount').value = '';

  const sortedPrices = [...rarityPrices].sort((a, b) => a.cost - b.cost);
  el('redeemGrid').innerHTML = sortedPrices
    .map((p) => `<button class="redeem-btn ${RARITY_CLASS[p.rarity]}" onclick="redeem('${p.rarity}')">
        <span>${RARITY_LABEL[p.rarity]}</span><span class="cost">Ð${p.cost}</span>
      </button>`)
    .join('');

  const ledgerDiv = el('sm-ledger');
  if (studentDetail.transactions.length === 0) {
    ledgerDiv.innerHTML = '<div class="ledger-empty">Todavía no hay movimientos.</div>';
    return;
  }
  const sorted = studentDetail.transactions.slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  let running = 0;
  const rowsArr = sorted.map((t) => {
    const monto = t.type === 'GANANCIA' ? t.amount : -t.amount;
    running += monto;
    return { t, monto, running };
  });
  rowsArr.reverse();
  const rowsHtml = rowsArr
    .map(({ t, monto, running }) => {
      const fecha = new Date(t.createdAt).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const cls = monto >= 0 ? 'mplus' : 'mminus';
      const sign = monto >= 0 ? '+' : '';
      const motivo = t.type === 'GANANCIA'
        ? (t.reason || 'Dracmas otorgadas')
        : `Canjeó carta ${RARITY_LABEL[t.rarity]} (Ð${t.amount})`;
      return `<tr><td>${fecha}</td><td>${escapeHtml(motivo)}</td><td class="${cls}">${sign}${monto}</td><td>Ð${running}</td></tr>`;
    })
    .join('');
  ledgerDiv.innerHTML = `<table class="ledger"><tr><th>Fecha</th><th>Motivo</th><th>Monto</th><th>Saldo</th></tr>${rowsHtml}</table>`;
}

async function reloadStudentAndGrid() {
  await renderStudentModal();
  await renderMain();
}

function quickAdd(amount) { addEarn(amount, 'Participación en clase'); }
async function customAdd() {
  const motivo = el('addMotivo').value.trim() || 'Otorgado en clase';
  const amount = parseInt(el('addAmount').value, 10);
  if (!amount || amount <= 0) { await showAlert('Escribe un monto válido.'); return; }
  await addEarn(amount, motivo);
}
async function addEarn(amount, reason) {
  try {
    await api(`/api/admin/students/${activeStudentId}/earn`, {
      method: 'POST',
      body: JSON.stringify({ amount, reason }),
    });
    await reloadStudentAndGrid();
  } catch (err) {
    await showAlert(err.message);
  }
}

async function redeem(rarity) {
  const price = rarityPrices.find((p) => p.rarity === rarity);
  const label = RARITY_LABEL[rarity];
  if (studentDetail.balance < price.cost) {
    await showAlert(`A ${studentDetail.name} le faltan Dracmas para la carta ${label} (tiene Ð${studentDetail.balance}, necesita Ð${price.cost}).`);
    return;
  }
  const ok = await showConfirm(`¿Canjear carta ${label} por Ð${price.cost} para ${studentDetail.name}?`);
  if (!ok) return;
  try {
    await api(`/api/admin/students/${activeStudentId}/redeem`, {
      method: 'POST',
      body: JSON.stringify({ rarity }),
    });
    await reloadStudentAndGrid();
  } catch (err) {
    await showAlert(err.message);
  }
}

/* ---- modales genéricos ---- */
function closeModal(id) { el(id).classList.add('hidden'); }
function openHelp() { el('helpOverlay').classList.remove('hidden'); }

checkSession();
