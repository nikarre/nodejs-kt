const router=require('express').Router();
const Joi=require('joi');
const {prisma}=require('../config');
const {publicUser}=require('../utils/user');
const {requireAuth,allowRoles}=require('../middleware/auth');
const run=require('../middleware/asyncHandler');
const validate=require('../middleware/validate');
router.patch('/users/:id/role',requireAuth,allowRoles('ADMIN'),validate(Joi.object({role:Joi.string().valid('USER','MODERATOR','ADMIN').required()})),run(async(req,res)=>{
  const id=Number(req.params.id);
  if (!Number.isSafeInteger(id)||id<1) return res.status(400).json({error:'Некорректный id'});
  res.json(await prisma.user.update({where:{id},data:{role:req.body.role},select:publicUser}));
}));
module.exports=router;
