const { prisma } = require('../config');
const { verifyAccessToken } = require('../utils/jwt');
const { publicUser } = require('../utils/user');
async function requireAuth(req,res,next) {
  const header = req.get('Authorization');
  if (!header || !header.startsWith('Bearer ')) return res.status(401).json({error:'Требуется access token'});
  let payload;
  try { payload = verifyAccessToken(header.slice(7)); }
  catch { return res.status(401).json({error:'Некорректный access token'}); }
  try {
    req.user = await prisma.user.findUnique({where:{id:Number(payload.sub)},select:publicUser});
    if (!req.user) return res.status(401).json({error:'Пользователь не найден'});
    next();
  } catch(e) { next(e); }
}
const allowRoles = (...roles) => (req,res,next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({error:'Недостаточно прав'});
  next();
};
module.exports={requireAuth,allowRoles};
