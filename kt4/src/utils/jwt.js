const jwt = require('jsonwebtoken');
const { randomUUID, createHash } = require('crypto');
const { jwtSecret, refreshSecret } = require('../config');
const makeAccessToken = user => jwt.sign({ sub: String(user.id), role: user.role, type: 'access' }, jwtSecret,{ expiresIn: '15m', algorithm:'HS256' });
const makeRefreshToken = user => jwt.sign({ sub: String(user.id), type:'refresh', jti:randomUUID() }, refreshSecret,{ expiresIn:'7d',algorithm:'HS256' });
const verifyAccessToken = token => {
  const payload = jwt.verify(token,jwtSecret,{algorithms:['HS256']});
  if (payload.type !== 'access') throw new Error('Некорректный токен');
  return payload;
};
const verifyRefreshToken = token => {
  const payload=jwt.verify(token,refreshSecret,{algorithms:['HS256']});
  if(payload.type!=='refresh') throw new Error('Некорректный токен');
  return payload;
};
const hashToken = token => createHash('sha256').update(token).digest('hex');
module.exports={makeAccessToken,makeRefreshToken,verifyAccessToken,verifyRefreshToken,hashToken};
