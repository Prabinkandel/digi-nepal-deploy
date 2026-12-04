const router=require('express').Router();
const {randomUUID}=require('node:crypto');
const auth=require('../middleware/auth'),admin=require('../middleware/adminAuth'),limit=require('../middleware/limits');
const {z,id,text,email,fail,query,page,searchFilter}=require('../utils/validation');
const Order=require('../models/Order'),Product=require('../models/Product'),User=require('../models/User'),Payment=require('../models/Payment');
const Audit=require('../models/Audit');
const {decorate}=require('../utils/catalog');
const mailer=require('../utils/mailer');
const normalizePhone=raw=>{const digits=String(raw||'').replace(/\D/g,'');const local=digits.startsWith('977')&&digits.length===13?digits.slice(3):digits;return /^9[678]\d{8}$/.test(local)?'977'+local:null;};

router.post('/',auth,limit('orders',20,3600,req=>req.user.id),async(req,res)=>{
 const data=z.object({product_id:id,request_key:z.string().uuid()}).strict().parse(req.body);
 const existing=await Order.findOne({request_key:data.request_key,user_id:req.user.id}).lean();
 if(existing)return res.json(existing);
 const product=await Product.findOne({id:data.product_id,is_active:1}).lean();
 if(!product)fail(404,'This product is unavailable.');
 if(Number(product.stock_out)===1||(product.stock!==null&&product.stock!==undefined&&Number(product.stock)<=0))fail(400,'This plan is currently out of stock.');
 const current=(await decorate([product]))[0];
 const order=await Order.create({id:randomUUID(),user_id:req.user.id,product_id:product.id,product_name:product.name,price:current.price,status:'pending',request_key:data.request_key});
 
 const refCode = String(order.id).slice(0, 8).toUpperCase();
 Audit.create({actor_id:req.user.id,action:'ORDER_PLACED',target:'order',outcome:'completed',status:201,detail:'#'+refCode+' '+order.product_name+' Rs '+Number(order.price).toLocaleString()}).catch(()=>{});
 const adminEmail = await mailer.getAdminEmail();

 // 1. Notify Customer
 if(req.user && req.user.email){
   mailer.sendMail({
     to:req.user.email,
     subject:`🛒 Order Confirmation - Ref #${refCode}`,
     html: mailer.wrapEmail('Order placed successfully!', '#15803d', `<p style="margin:0 0 10px">Hello <strong>${req.user.name || 'Customer'}</strong>,</p><p style="margin:0 0 10px">Thank you for your order of <strong>${order.product_name}</strong>.</p><div style="background:#f6f6f8;padding:14px 16px;border-radius:10px;margin:14px 0"><p style="margin:3px 0">Order Ref: <strong>#${refCode}</strong></p><p style="margin:3px 0">Product: <strong>${order.product_name}</strong></p><p style="margin:3px 0">Total: <strong>Rs ${Number(order.price).toLocaleString()}</strong></p><p style="margin:3px 0">Status: <strong style="color:#b45309">PENDING PAYMENT</strong></p></div><p style="color:#55555e;font-size:13px;margin:0">Complete your payment by QR scan on the website to activate your subscription.</p>`)
   }).catch(()=>{});
 }

 // 2. Notify Admin Gmail
 if(adminEmail){
   mailer.sendMail({
     to:adminEmail,
     subject:`🚨 NEW ORDER PLACED: ${order.product_name} (Ref #${refCode})`,
     html: mailer.wrapEmail('New order placed', '#e50914', mailer.detailRows([['Customer', req.user.name + ' (' + req.user.email + ')'],['Product', order.product_name],['Price', 'Rs ' + Number(order.price).toLocaleString()],['Order Ref', '#' + refCode]]), { admin: true })
   }).catch(()=>{});
 }

 res.status(201).json(order);
});

/* Guest checkout (owner order 2026-12-04): a visitor with no account
   can place a real order. The record carries the guest's name, email
   and contact number with is_guest set and user_id null; the price is
   computed server-side from the product record and the stock guard
   applies exactly as for signed-in orders. Status starts 'pending'. */
router.post('/guest',limit('guest-orders',10,3600),async(req,res)=>{
 const data=z.object({product_id:id,request_key:z.string().uuid(),guest_name:z.string().trim().min(2).max(100),guest_email:email,guest_phone:text(40)}).strict().parse(req.body);
 const phone=normalizePhone(data.guest_phone);
 if(!phone)fail(400,'Please enter a valid Nepali mobile number.');
 const existing=await Order.findOne({request_key:data.request_key}).lean();
 if(existing)return res.json(existing);
 const product=await Product.findOne({id:data.product_id,is_active:1}).lean();
 if(!product)fail(404,'This product is unavailable.');
 if(Number(product.stock_out)===1||(product.stock!==null&&product.stock!==undefined&&Number(product.stock)<=0))fail(400,'This plan is currently out of stock.');
 const current=(await decorate([product]))[0];
 const order=await Order.create({id:randomUUID(),user_id:null,is_guest:true,guest_name:data.guest_name,guest_email:data.guest_email,guest_phone:phone,product_id:product.id,product_name:product.name,price:current.price,status:'pending',request_key:data.request_key});
 const refCode=String(order.id).slice(0,8).toUpperCase();
 Audit.create({actor_id:'guest',action:'ORDER_PLACED',target:'order',outcome:'completed',status:201,detail:'#'+refCode+' '+order.product_name+' Rs '+Number(order.price).toLocaleString()+' (guest: '+data.guest_name+', +'+phone+')'}).catch(()=>{});
 const adminEmail=await mailer.getAdminEmail();
 mailer.sendMail({
   to:data.guest_email,
   subject:`🛒 Order Confirmation - Ref #${refCode}`,
   html: mailer.wrapEmail('Order placed successfully!', '#15803d', `<p style="margin:0 0 10px">Hello <strong>${data.guest_name}</strong>,</p><p style="margin:0 0 10px">Thank you for your order of <strong>${order.product_name}</strong>.</p><div style="background:#f6f6f8;padding:14px 16px;border-radius:10px;margin:14px 0"><p style="margin:3px 0">Order Ref: <strong>#${refCode}</strong></p><p style="margin:3px 0">Product: <strong>${order.product_name}</strong></p><p style="margin:3px 0">Total: <strong>Rs ${Number(order.price).toLocaleString()}</strong></p><p style="margin:3px 0">Status: <strong style="color:#b45309">PENDING PAYMENT</strong></p></div><p style="color:#55555e;font-size:13px;margin:0">Complete your payment on WhatsApp to activate your subscription.</p>`)
 }).catch(()=>{});
 if(adminEmail){
   mailer.sendMail({
     to:adminEmail,
     subject:`🚨 NEW GUEST ORDER PLACED: ${order.product_name} (Ref #${refCode})`,
     html: mailer.wrapEmail('New guest order placed', '#e50914', mailer.detailRows([['Customer', data.guest_name + ' (' + data.guest_email + ')'],['Contact', '+' + phone],['Guest order', 'Yes — no account'],['Product', order.product_name],['Price', 'Rs ' + Number(order.price).toLocaleString()],['Order Ref', '#' + refCode]]), { admin: true })
   }).catch(()=>{});
 }
 res.status(201).json(order);
});

router.get('/my',auth,async(req,res)=>res.json(await page(Order,{user_id:req.user.id},query(req))));

router.get('/all',admin,async(req,res)=>{
 const q=query(req);let filter={};
 if(q.search){
   const matchingUsers=await User.find(searchFilter(q.search,['name','email'])).select('id').lean();
   const userIds=matchingUsers.map(u=>u.id);
   const searchRegex={ $regex: q.search.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), $options: 'i' };
   const matchingPayments=await Payment.find({phone:searchRegex}).select('order_id').lean();
   filter.$or=[
     { product_name: searchRegex },
     { id: searchRegex },
     { user_id: { $in: userIds } },
     { id: { $in: matchingPayments.map(p=>p.order_id) } },
     { guest_name: searchRegex },
     { guest_email: searchRegex },
     { guest_phone: searchRegex }
   ];
 }
 if(q.status)filter.status=z.enum(['pending','verified','rejected','delivered']).parse(q.status);
 const result=await page(Order,filter,q);
 const users=await User.find({id:{$in:result.items.map(o=>o.user_id)}}).select('id name email').lean();
 const orderIds=result.items.map(o=>o.id);
 const payments=orderIds.length?await Payment.find({order_id:{$in:orderIds}}).sort({created_at:-1}).lean():[];
 const payByOrder={};
 for(const p of payments){if(!payByOrder[p.order_id])payByOrder[p.order_id]=p;}
 result.items=result.items.map(o=>{const p=payByOrder[o.id];const u=users.find(x=>x.id===o.user_id);return {...o,is_guest:!!o.is_guest,guest_phone:o.guest_phone||'',user_name:o.is_guest?(o.guest_name||'Guest'):(u?.name||'Unknown'),user_email:o.is_guest?(o.guest_email||''):(u?.email||''),payment_phone:p?.phone||o.guest_phone||'',payment_screenshot:p?.screenshot_url||'',payment_method:p?.payment_method||'',payment_txn:p?.transaction_id||'',payment_status:p?.status||'',payer_name:p?.payer_name||''};});
 const [cAll,cPending,cVerified,cDelivered,cRejected]=await Promise.all([Order.countDocuments({}),Order.countDocuments({status:'pending'}),Order.countDocuments({status:'verified'}),Order.countDocuments({status:'delivered'}),Order.countDocuments({status:'rejected'})]);
 result.counts={all:cAll,pending:cPending,verified:cVerified,delivered:cDelivered,rejected:cRejected};
 res.json(result);
});


router.post('/deliver-all',admin,async(req,res)=>{
 const open=await Order.find({status:{$nin:['delivered','rejected']}});
 let delivered=0;
 for(const order of open){
  order.status='delivered'; await order.save(); delivered++;
  const user=await User.findOne({id:order.user_id}).lean();
  if(user&&user.email){
   mailer.sendMail({to:user.email,subject:'\u{1F389} Your Subscription is DELIVERED & Active!',html:mailer.wrapEmail('Order DELIVERED', '#15803d', '<p style="margin:0 0 10px">Hello <strong>'+user.name+'</strong>,</p><p style="margin:0 0 10px">Your order for <strong>'+order.product_name+'</strong> has been <strong style="color:#15803d">DELIVERED</strong>. Enjoy!</p><p style="margin:3px 0">Order Ref: <strong>#'+String(order.id).slice(0,8).toUpperCase()+'</strong></p>')}).catch(()=>{});
  }
 }
 res.json({delivered});
});

router.put('/:id/status',admin,async(req,res)=>{
 const data=z.object({status:z.enum(['pending','verified','rejected','delivered']),note:text(1000).default('')}).strict().parse(req.body);
 const orderId=id.parse(req.params.id);
 let order;
 try {
  order=await require('mongoose').connection.transaction(async session=>{
   const current=await Order.findOne({id:orderId}).session(session);
   if(!current)fail(404,'Order not found.');
   if(current.status==='delivered'&&data.status==='rejected')fail(409,'This order is already delivered and cannot be rejected.');
   current.status=data.status;if(data.note)current.note=data.note;await current.save({session});return current;
  });
 } catch(err) {
  if(/Transaction numbers are only allowed|replica set|transactions are not supported/i.test(String(err?.message||''))){
   const current=await Order.findOne({id:orderId});
   if(!current)fail(404,'Order not found.');
   current.status=data.status;if(data.note)current.note=data.note;await current.save();
   order=current;
  } else { throw err; }
 }

 const user = await User.findOne({ id: order.user_id }).lean();
 const adminEmail = await mailer.getAdminEmail();
 const refCode = String(order.id).slice(0, 8).toUpperCase();

 const statusTitles = {
   delivered: '🎉 Your Subscription is DELIVERED & Active!',
   verified: '✅ Order & Payment VERIFIED!',
   rejected: '❌ Order Update: REJECTED',
   pending: '⏳ Order Status Updated to PENDING'
 };

 const statusColors = {
   delivered: '#4ade80',
   verified: '#60a5fa',
   rejected: '#f87171',
   pending: '#fbbf24'
 };

 // 1. Send Email to Customer
 if(user && user.email){
   mailer.sendMail({
     to: user.email,
     subject: `📦 Order ${data.status.toUpperCase()}: ${order.product_name} (Ref #${refCode})`,
     html: mailer.wrapEmail(statusTitles[data.status] || `Order ${data.status}`, ({delivered:'#15803d',verified:'#1d4ed8',rejected:'#dc2626',pending:'#b45309'})[data.status] || '#17171c', `<p style="margin:0 0 10px">Hello <strong>${user.name}</strong>,</p><p style="margin:0 0 10px">Your order for <strong>${order.product_name}</strong> is now <strong>${data.status.toUpperCase()}</strong>.</p><div style="background:#f6f6f8;padding:14px 16px;border-radius:10px;margin:14px 0"><p style="margin:3px 0">Order Ref: <strong>#${refCode}</strong></p><p style="margin:3px 0">Product: <strong>${order.product_name}</strong></p>${data.note ? `<p style="margin:8px 0 0;padding-top:8px;border-top:1px solid #e2e2e8;color:#33333a">Note: ${data.note}</p>` : ''}</div><p style="color:#55555e;font-size:13px;margin:0">You can view your order history anytime by signing into your account.</p>`)
   }).catch(()=>{});
 }

 // 2. Send Email to Admin Gmail
 if(adminEmail){
   mailer.sendMail({
     to: adminEmail,
     subject: `🔔 Admin Update: Order #${refCode} set to ${data.status.toUpperCase()}`,
     html: mailer.wrapEmail('Order status changed', statusColors[data.status] || '#17171c', mailer.detailRows([['Order Ref', '#' + refCode],['Customer', (user && user.name || 'Customer') + ' (' + (user && user.email || '') + ')'],['Product', order.product_name],['New Status', '<span style="color:' + statusColors[data.status] + '">' + data.status.toUpperCase() + '</span>']].concat(data.note ? [['Note', data.note]] : [])), { admin: true })
   }).catch(()=>{});
 }

 res.json(order);
});

router.delete('/bulk-all',admin,async(req,res)=>{
 const result=await Order.deleteMany({});
 res.json({deleted:result.deletedCount||0});
});

router.delete('/:id',admin,async(req,res)=>{
 const orderId=id.parse(req.params.id);
 const order=await Order.findOneAndDelete({id:orderId});
 if(!order)fail(404,'Order not found.');
 res.json({message:'Order deleted'});
});

module.exports=router;
