const express = require('express');
const prisma = require('../db');

const router = express.Router();

function computeBalance(transactions) {
  return transactions.reduce((sum, t) => {
    return t.type === 'GANANCIA' ? sum + t.amount : sum - t.amount;
  }, 0);
}

router.get('/courses', async (req, res) => {
  const courses = await prisma.course.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
  res.json(courses);
});

router.get('/courses/:courseId/students', async (req, res) => {
  const students = await prisma.student.findMany({
    where: { courseId: req.params.courseId },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
  res.json(students);
});

router.get('/rarity-prices', async (req, res) => {
  const prices = await prisma.rarityPrice.findMany({ orderBy: { cost: 'asc' } });
  res.json(prices);
});

router.get('/students/:id', async (req, res) => {
  const student = await prisma.student.findUnique({
    where: { id: req.params.id },
    include: {
      course: { select: { id: true, name: true } },
      transactions: { orderBy: { createdAt: 'desc' } },
    },
  });

  if (!student) {
    return res.status(404).json({ error: 'Alumno no encontrado' });
  }

  const balance = computeBalance(student.transactions);
  const redeemedCards = student.transactions
    .filter((t) => t.type === 'CANJE')
    .map((t) => ({ rarity: t.rarity, cost: t.amount, redeemedAt: t.createdAt }));

  res.json({
    id: student.id,
    name: student.name,
    course: student.course,
    balance,
    transactions: student.transactions,
    redeemedCards,
  });
});

module.exports = router;
