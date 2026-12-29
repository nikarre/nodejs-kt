const express = require('express');
const Joi = require('joi');
const { prisma } = require('../config');
const validate = require('../middleware/validate');
const run = require('../middleware/asyncHandler');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { publicUser } = require('../utils/user');
router.use(requireAuth);
const fields = { title: Joi.string().trim().min(1), content: Joi.string().allow('', null), published: Joi.boolean(),
  tags: Joi.array().items(Joi.string().trim().min(1)).unique() };
const create = Joi.object({ ...fields, title: fields.title.required(), authorId: Joi.forbidden() });
const patch = Joi.object(fields).min(1);
const query = Joi.object({ search: Joi.string().trim().allow(''), published: Joi.boolean(),
  authorId: Joi.number().integer().positive(), page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10) });
const include = { author: {select:publicUser}, tags: true };
router.param('id', (req, res, next, value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Некорректный id' });
  req.id = id;
  next();
});
async function postData(body, updating = false) {
  const { tags, ...data } = body;
  if (data.authorId !== undefined && !await prisma.user.findUnique({ where: { id: data.authorId } })) {
    const err = new Error('Автор не найден'); err.code = 'P2003'; throw err;
  }
  if (tags !== undefined) data.tags = {
    ...(updating ? { set: [] } : {}),
    connectOrCreate: tags.map(name => ({ where: { name }, create: { name } }))
  };
  return data;
}
router.get('/', validate(query, 'query'), run(async (req, res) => {
  const { search, authorId, published, page, limit } = req.query;
  const where = { ...(authorId === undefined ? {} : { authorId }), ...(published === undefined ? {} : { published }) };
  if (search) {
    // SQLite LIKE не поддерживает Unicode case folding. Сравнение title через
    // toLocaleLowerCase позволяет искать также кириллицу без учёта регистра.
    const candidates = await prisma.post.findMany({ where, select: { id: true, title: true } });
    where.id = { in: candidates.filter(p => p.title.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(p => p.id) };
  }
  const [total, data] = await prisma.$transaction([
    prisma.post.count({ where }),
    prisma.post.findMany({ where, include, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit })
  ]);
  res.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } });
}));
router.post('/', validate(create), run(async (req, res) => {
  const data = await postData({...req.body, authorId:req.user.id});
  res.status(201).json(await prisma.post.create({ data, include }));
}));
router.get('/:id', run(async (req, res) => {
  const post = await prisma.post.findUnique({ where: { id: req.id }, include });
  if (!post) return res.status(404).json({ error: 'Пост не найден' });
  res.json(post);
}));
async function ownsPost(req,res,next) {
  try {
    const post = await prisma.post.findUnique({where:{id:req.id}});
    if(!post) return res.status(404).json({error:'Пост не найден'});
    if(req.user.role==='USER' && post.authorId !== req.user.id) return res.status(403).json({error:'Нельзя менять чужие записи'});
    next();
  } catch(e){next(e);}
}
router.patch('/:id', ownsPost, validate(patch), run(async (req, res) => {
  const data = await postData(req.body, true);
  res.json(await prisma.post.update({ where: { id: req.id }, data, include }));
}));
router.delete('/:id', ownsPost, run(async (req, res) => {
  await prisma.post.delete({ where: { id: req.id } });
  res.status(204).end();
}));
module.exports = router;
