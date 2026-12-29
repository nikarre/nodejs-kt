module.exports = (err, req, res, next) => {
  if (err.code === 'P2002') return res.status(409).json({ error: 'Такая запись уже существует' });
  if (err.code === 'P2025') return res.status(404).json({ error: 'Запись не найдена' });
  if (err.code === 'P2003') return res.status(400).json({ error: 'Связанная запись не найдена' });
  if (err.status === 413) return res.status(413).json({ error: 'Слишком большой запрос' });
  if (err.status === 400) return res.status(400).json({ error: 'Некорректный запрос' });
  console.error(err);
  res.status(500).json({ error: 'Ошибка сервера' });
};
