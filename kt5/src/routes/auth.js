const router = require('express').Router();
const Joi = require('joi');
const bcrypt = require('bcryptjs');
const {rateLimit} = require('express-rate-limit');
const {prisma} = require('../config');
const {makeAccessToken,makeRefreshToken,verifyRefreshToken,hashToken}=require('../utils/jwt');
const {publicUser}=require('../utils/user');
const {requireAuth}=require('../middleware/auth');
const validate=require('../middleware/validate');
const run=require('../middleware/asyncHandler');
const registerSchema=Joi.object({
  email:Joi.string().email().lowercase().required(),name:Joi.string().trim().min(1).required(),
  password:Joi.string().min(8).max(72).required()
});
const loginSchema=Joi.object({email:Joi.string().email().lowercase().required(),password:Joi.string().min(1).max(72).required()});
const options={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/auth'};
const cookieName='refreshToken';
const limiter=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Повторите вход позже'}});
async function issue(user,res) {
  const refreshToken=makeRefreshToken(user);
  await prisma.user.update({where:{id:user.id},data:{refreshTokenHash:hashToken(refreshToken)}});
  res.cookie(cookieName,refreshToken,{...options,maxAge:7*24*60*60*1000});
  return {accessToken:makeAccessToken(user),refreshToken};
}
router.post('/register',validate(registerSchema),run(async(req,res)=>{
  const {name,email,password}=req.body;
  const passwordHash=await bcrypt.hash(password,12);
  const user=await prisma.user.create({data:{name,email,passwordHash},select:publicUser});
  res.status(201).json(user);
}));
router.post('/login',limiter,validate(loginSchema),run(async(req,res)=>{
  const {email,password}=req.body;
  const user=await prisma.user.findUnique({where:{email}});
  if (!user || !await bcrypt.compare(password,user.passwordHash)) return res.status(401).json({error:'Неверный email или пароль'});
  res.json(await issue(user,res));
}));
router.post('/refresh',run(async(req,res)=>{
  const token=req.cookies[cookieName];
  let payload;
  try { payload=verifyRefreshToken(token); } catch {return res.status(401).json({error:'Некорректный refresh token'});}
  const user=await prisma.user.findUnique({where:{id:Number(payload.sub)}});
  if(!user || user.refreshTokenHash!==hashToken(token)) return res.status(401).json({error:'Refresh token отозван'});
  // Refresh передаётся только в новой httpOnly cookie.
  const result=await issue(user,res);
  res.json({accessToken:result.accessToken});
}));
router.post('/logout',run(async(req,res)=>{
  const token=req.cookies[cookieName];
  if(token) {
    try {
      const payload=verifyRefreshToken(token);
      await prisma.user.updateMany({where:{id:Number(payload.sub),refreshTokenHash:hashToken(token)},data:{refreshTokenHash:null}});
    } catch {}
  }
  res.clearCookie(cookieName,options);
  res.status(204).end();
}));
router.get('/me',requireAuth,(req,res)=>res.json(req.user));
module.exports=router;
