const express = require('express');
const Joi = require('joi');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');

const router = express.Router();

let products = [];
let nextId = 1;

const categories = ['electronics', 'clothing', 'food', 'other'];

const fullSchema = Joi.object({
  name: Joi.string().min(2).max(100).required(),
  price: Joi.number().greater(0).required(),
  category: Joi.string().valid(...categories).required(),
  stock: Joi.number().integer().min(0).default(0),
  description: Joi.string().max(500)
});

const patchSchema = Joi.object({
  name: Joi.string().min(2).max(100),
  price: Joi.number().greater(0),
  category: Joi.string().valid(...categories),
  stock: Joi.number().integer().min(0),
  description: Joi.string().max(500)
}).min(1);

router.get('/', (req, res) => {
  let result = products;
  if (req.query.category) {
    result = result.filter((p) => p.category === req.query.category);
  }
  if (req.query.minPrice) {
    result = result.filter((p) => p.price >= Number(req.query.minPrice));
  }
  if (req.query.maxPrice) {
    result = result.filter((p) => p.price <= Number(req.query.maxPrice));
  }
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const start = (page - 1) * limit;
  res.json({
    data: result.slice(start, start + limit),
    total: result.length,
    page: page,
    limit: limit
  });
});

router.get('/:id', (req, res) => {
  const product = products.find((p) => p.id === Number(req.params.id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.json(product);
});

router.post('/', validate(fullSchema), (req, res) => {
  const product = {
    id: nextId++,
    ...req.body,
    createdAt: new Date().toISOString()
  };
  products.push(product);
  res.status(201).json(product);
});

router.put('/:id', validate(fullSchema), (req, res) => {
  const index = products.findIndex((p) => p.id === Number(req.params.id));
  if (index === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const old = products[index];
  products[index] = {
    id: old.id,
    ...req.body,
    imageUrl: old.imageUrl,
    createdAt: old.createdAt
  };
  res.json(products[index]);
});

router.patch('/:id', validate(patchSchema), (req, res) => {
  const product = products.find((p) => p.id === Number(req.params.id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  Object.assign(product, req.body);
  res.json(product);
});

router.delete('/:id', (req, res) => {
  const index = products.findIndex((p) => p.id === Number(req.params.id));
  if (index === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  products.splice(index, 1);
  res.status(204).send();
});

router.post('/:id/image', upload.single('image'), (req, res) => {
  const product = products.find((p) => p.id === Number(req.params.id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  if (!req.file) {
    return res.status(400).json({ error: 'File is required' });
  }
  product.imageUrl = '/uploads/products/' + req.file.filename;
  res.json(product);
});

module.exports = router;
