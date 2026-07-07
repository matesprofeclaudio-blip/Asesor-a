const express = require('express');
const prisma = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const VALID_RARITIES = ['COMUN', 'RARA', 'EPICA', 'LEGENDARIA'];

async function getOwnedCourse(courseId, teacherId) {
  const course = await prisma.course.findFirst({ where: { id: courseId, teacherId } });
  return course;
}

async function getOwnedStudent(studentId, teacherId) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { course: true },
  });
  if (!student || student.course.teacherId !== teacherId) return null;
  return student;
}

function computeBalance(transactions) {
  return transactions.reduce((sum, t) => {
    return t.type === 'GANANCIA' ? sum + t.amount : sum - t.amount;
  }, 0);
}

// ── Cursos ──
router.get('/courses', async (req, res) => {
  const courses = await prisma.course.findMany({
    where: { teacherId: req.teacher.id },
    orderBy: { name: 'asc' },
    include: { _count: { select: { students: true } } },
  });
  res.json(courses);
});

router.post('/courses', async (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nombre requerido' });
  try {
    const course = await prisma.course.create({
      data: { name: name.trim(), teacherId: req.teacher.id },
    });
    res.status(201).json(course);
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'Ya existe un curso con ese nombre' });
    throw err;
  }
});

router.delete('/courses/:id', async (req, res) => {
  const course = await getOwnedCourse(req.params.id, req.teacher.id);
  if (!course) return res.status(404).json({ error: 'Curso no encontrado' });
  await prisma.course.delete({ where: { id: course.id } });
  res.json({ ok: true });
});

// ── Alumnos ──
router.get('/courses/:courseId/students', async (req, res) => {
  const course = await getOwnedCourse(req.params.courseId, req.teacher.id);
  if (!course) return res.status(404).json({ error: 'Curso no encontrado' });

  const students = await prisma.student.findMany({
    where: { courseId: course.id },
    orderBy: { name: 'asc' },
    include: { transactions: true },
  });

  res.json(
    students.map((s) => ({
      id: s.id,
      name: s.name,
      balance: computeBalance(s.transactions),
    }))
  );
});

router.post('/courses/:courseId/students', async (req, res) => {
  const course = await getOwnedCourse(req.params.courseId, req.teacher.id);
  if (!course) return res.status(404).json({ error: 'Curso no encontrado' });

  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nombre requerido' });

  const student = await prisma.student.create({
    data: { name: name.trim(), courseId: course.id },
  });
  res.status(201).json(student);
});

router.delete('/students/:id', async (req, res) => {
  const student = await getOwnedStudent(req.params.id, req.teacher.id);
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });
  await prisma.student.delete({ where: { id: student.id } });
  res.json({ ok: true });
});

router.get('/students/:id', async (req, res) => {
  const student = await getOwnedStudent(req.params.id, req.teacher.id);
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });

  const transactions = await prisma.transaction.findMany({
    where: { studentId: student.id },
    orderBy: { createdAt: 'desc' },
  });

  res.json({
    id: student.id,
    name: student.name,
    course: { id: student.course.id, name: student.course.name },
    balance: computeBalance(transactions),
    transactions,
  });
});

// ── Dracmas y canjes ──
router.post('/students/:id/earn', async (req, res) => {
  const student = await getOwnedStudent(req.params.id, req.teacher.id);
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });

  const amount = Number(req.body && req.body.amount);
  const reason = (req.body && req.body.reason) || null;
  if (!Number.isInteger(amount) || amount <= 0) {
    return res.status(400).json({ error: 'La cantidad debe ser un entero positivo' });
  }

  const transaction = await prisma.transaction.create({
    data: {
      studentId: student.id,
      type: 'GANANCIA',
      amount,
      reason,
      teacherId: req.teacher.id,
    },
  });
  res.status(201).json(transaction);
});

router.post('/students/:id/redeem', async (req, res) => {
  const student = await getOwnedStudent(req.params.id, req.teacher.id);
  if (!student) return res.status(404).json({ error: 'Alumno no encontrado' });

  const { rarity } = req.body || {};
  if (!VALID_RARITIES.includes(rarity)) {
    return res.status(400).json({ error: 'Rareza inválida' });
  }

  const priceRow = await prisma.rarityPrice.findUnique({ where: { rarity } });
  if (!priceRow) return res.status(404).json({ error: 'No hay precio configurado para esta rareza' });

  const transactions = await prisma.transaction.findMany({ where: { studentId: student.id } });
  const balance = computeBalance(transactions);
  if (balance < priceRow.cost) {
    return res.status(400).json({ error: `Dracmas insuficientes (saldo: ${balance}, costo: ${priceRow.cost})` });
  }

  const transaction = await prisma.transaction.create({
    data: {
      studentId: student.id,
      type: 'CANJE',
      amount: priceRow.cost,
      rarity,
      reason: (req.body && req.body.reason) || null,
      teacherId: req.teacher.id,
    },
  });
  res.status(201).json(transaction);
});

router.delete('/transactions/:id', async (req, res) => {
  const transaction = await prisma.transaction.findUnique({
    where: { id: req.params.id },
    include: { student: { include: { course: true } } },
  });
  if (!transaction || transaction.student.course.teacherId !== req.teacher.id) {
    return res.status(404).json({ error: 'Movimiento no encontrado' });
  }
  await prisma.transaction.delete({ where: { id: transaction.id } });
  res.json({ ok: true });
});

// ── Precios por rareza ──
router.get('/rarity-prices', async (req, res) => {
  const prices = await prisma.rarityPrice.findMany({ orderBy: { cost: 'asc' } });
  res.json(prices);
});

router.put('/rarity-prices/:rarity', async (req, res) => {
  const { rarity } = req.params;
  if (!VALID_RARITIES.includes(rarity)) return res.status(400).json({ error: 'Rareza inválida' });
  const cost = Number(req.body && req.body.cost);
  if (!Number.isInteger(cost) || cost <= 0) return res.status(400).json({ error: 'Costo inválido' });

  const price = await prisma.rarityPrice.upsert({
    where: { rarity },
    update: { cost },
    create: { rarity, cost },
  });
  res.json(price);
});

module.exports = router;
