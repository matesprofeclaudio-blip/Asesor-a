require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const RARITY_PRICES = [
  { rarity: 'COMUN', cost: 8 },
  { rarity: 'RARA', cost: 14 },
  { rarity: 'EPICA', cost: 20 },
  { rarity: 'LEGENDARIA', cost: 30 },
];

async function main() {
  const email = (process.env.SEED_TEACHER_EMAIL || 'profe@asesoria.cl').toLowerCase().trim();
  const name = process.env.SEED_TEACHER_NAME || 'Profesor Claudio Uribe';
  const password = process.env.SEED_TEACHER_PASSWORD || 'cambiar123';

  const passwordHash = await bcrypt.hash(password, 10);

  const teacher = await prisma.teacher.upsert({
    where: { email },
    update: {},
    create: { email, name, passwordHash },
  });
  console.log(`Profesor listo: ${teacher.email}`);
  if (!process.env.SEED_TEACHER_PASSWORD) {
    console.log(`  Contraseña por defecto: ${password} (cámbiala luego de iniciar sesión)`);
  }

  for (const rp of RARITY_PRICES) {
    await prisma.rarityPrice.upsert({
      where: { rarity: rp.rarity },
      update: {},
      create: rp,
    });
  }
  console.log('Precios por rareza listos: Común Đ8, Rara Đ14, Épica Đ20, Legendaria Đ30');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
