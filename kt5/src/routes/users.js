const router=require('express').Router();
const {prisma}=require('../config');
const {publicUser}=require('../utils/user');
const {requireAuth,allowRoles}=require('../middleware/auth');
const run=require('../middleware/asyncHandler');
router.get('/',requireAuth,allowRoles('MODERATOR','ADMIN'),run(async(req,res)=>res.json(await prisma.user.findMany({select:publicUser}))));
module.exports=router;
