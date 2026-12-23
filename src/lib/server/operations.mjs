import { dateValue, badRequest } from './data.mjs';
import { isUUID } from '../notifications.mjs';
export const operationActions = new Set(['private-create','private-status','announcement','push-retry']);
export async function operationsRpc(db,action,payload,key=null){
 const {data,error}=await db.rpc(action==='announcement'?'uniride_announcement_v21':'uniride_operations_v6',action==='announcement'?{p_payload:payload,p_key:key}:{p_action:action,p_payload:payload,p_key:key});
 if(error&&action==='announcement'&&['PGRST202','42883'].includes(error.code))throw Object.assign(new Error('يلزم تطبيق ترحيل جمهور التنويهات v21.'),{status:503,code:'ANNOUNCEMENT_SETUP_REQUIRED'});
 if(error){if(['PGRST202','42883'].includes(error.code))throw Object.assign(new Error('هذه الميزة تحتاج تطبيق ترحيل العمليات v6.'),{status:503,expose:true});if(['P0001','23514','23502','22P02'].includes(error.code))throw Object.assign(new Error(error.code==='P0001'?error.message:'بيانات الطلب غير صالحة.'),{status:409});throw error;}return data;
}
export async function executeOperation(db,user,{action,payload:p,key}){
 if(action==='private-create'?user.role!=='student':user.role!=='admin')throw Object.assign(new Error('غير مسموح.'),{status:403});
 if(!isUUID(key))throw badRequest('مفتاح العملية غير صالح.');
 const fields={ 'private-create':['vehicle','service_date','requested_time','passengers','pickup','destination','phone','note'],'private-status':['id','version','status','admin_note'],announcement:['title','body','audience'],'push-retry':[] }[action];
 if(!fields||Object.keys(p).some(k=>!fields.includes(k)))throw badRequest('حقول غير مسموحة.');
 const text=(key,max,required=true)=>{if(typeof p[key]!=='string'||p[key].length>max||required&&!p[key].trim())throw badRequest('أكمل البيانات المطلوبة ضمن الطول المسموح.');};
 if(action==='private-create'){dateValue(p.service_date,true);if(!['van','taxi'].includes(p.vehicle)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.requested_time||'')||!Number.isInteger(p.passengers)||p.passengers<1||p.passengers>30)throw badRequest('بيانات المركبة أو الموعد غير صالحة.');text('pickup',300);text('destination',300);text('phone',40);if(p.phone.trim().length<5)throw badRequest('رقم التواصل غير صالح.');text('note',1000,false);}
 if(action==='private-status'){if(!isUUID(p.id)||!Number.isSafeInteger(p.version)||p.version<1||!['accepted','rejected','completed'].includes(p.status))throw badRequest('حالة الطلب غير صالحة.');text('admin_note',1000,false);}
 if(action==='announcement'){text('title',100);text('body',1000);if(p.audience!==undefined&&!['all','students','drivers'].includes(p.audience))throw badRequest('اختر جمهورًا صالحًا للتنويه.');}
 return {data:await operationsRpc(db,action,p,key)};
}
