module.exports = (schema, source = 'body') => (req, res, next) => {
  const { value, error } = schema.validate(req[source], { abortEarly: false });
  if (error) return res.status(400).json({ error: error.details.map(d => d.message).join('; ') });
  req[source] = value;
  next();
};
