const express = require('express');
const Joi = require('joi');
const { prisma } = require('../config');
const validate = require('../middleware/validate');
const run = require('../middleware/asyncHandler');
const router = express.Router();
const fields = { email: Joi.string().email(), name: Joi.string().trim().min(1), role: Joi.string().valid('USER', 'ADMIN') };
const create = Joi.object({ ...fields, email: fields.email.required(), name: fields.name.required() });
const patch = Joi.object(fields).min(1);
router.param('id', (req, res, next, value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Некорректный id' });
  req.id = id;
  next();
});
router.get('/', run(async (req, res) => res.json(await prisma.user.findMany({ orderBy: { id: 'asc' } }))));
router.post('/', validate(create), run(async (req, res) => res.status(201).json(await prisma.user.create({ data: req.body }))));
router.get('/:id', run(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.id }, include: { posts: { orderBy: { createdAt: 'desc' } } } });
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json(user);
}));
router.patch('/:id', validate(patch), run(async (req, res) => res.json(await prisma.user.update({ where: { id: req.id }, data: req.body }))));
router.delete('/:id', run(async (req, res) => {
  await prisma.user.delete({ where: { id: req.id } });
  res.status(204).end();
}));
module.exports = router;
