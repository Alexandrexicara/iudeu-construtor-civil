const express=require('express');
const helmet=require('helmet');
const multer=require('multer');
const bcrypt=require('bcryptjs');
const jwt=require('jsonwebtoken');
const {Pool}=require('pg');
const path=require('path');
const app=express();
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL?.includes('neon.tech')?{rejectUnauthorized:false}:undefined});
const PORT=process.env.PORT||3000;
const JWT_SECRET=process.env.JWT_SECRET;
if(!process.env.DATABASE_URL||!JWT_SECRET){console.error('Configure DATABASE_URL e JWT_SECRET.');process.exit(1);}
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'2mb'}));
app.use(express.static(path.join(__dirname,'public')));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:40*1024*1024},fileFilter:(req,file,cb)=>cb(null,/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(file.mimetype))});
async function init(){
 await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
 CREATE TABLE IF NOT EXISTS admin_users(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
 CREATE TABLE IF NOT EXISTS services(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),title TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'Construção civil',description TEXT NOT NULL,pricing_unit TEXT NOT NULL DEFAULT 'serviço',price NUMERIC(12,2),estimated_days INTEGER,work_type TEXT NOT NULL DEFAULT 'completo',active BOOLEAN DEFAULT true,created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now());
 CREATE TABLE IF NOT EXISTS media(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),service_id UUID REFERENCES services(id) ON DELETE SET NULL,media_type TEXT NOT NULL,file_url TEXT NOT NULL,caption TEXT,created_at TIMESTAMPTZ DEFAULT now());
 ALTER TABLE media ADD COLUMN IF NOT EXISTS file_data BYTEA;
 ALTER TABLE media ADD COLUMN IF NOT EXISTS mime_type TEXT;
 ALTER TABLE media ADD COLUMN IF NOT EXISTS original_name TEXT;
 CREATE TABLE IF NOT EXISTS site_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TIMESTAMPTZ DEFAULT now());
 CREATE TABLE IF NOT EXISTS site_assets(asset_key TEXT PRIMARY KEY,file_data BYTEA NOT NULL,mime_type TEXT NOT NULL,original_name TEXT,updated_at TIMESTAMPTZ DEFAULT now());
 CREATE TABLE IF NOT EXISTS customer_messages(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),name TEXT NOT NULL,phone TEXT NOT NULL,message TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now());`);
 await pool.query(`INSERT INTO site_settings(key,value) VALUES ('professional_name','Ildeu Construtor Civil'),('whatsapp',''),('instagram',''),('facebook',''),('bio','Serviços de construção civil, reformas, alvenaria, carpintaria e acabamento.') ON CONFLICT(key) DO NOTHING`);
 await pool.query("UPDATE site_settings SET value='Ildeu Construtor Civil',updated_at=now() WHERE key='professional_name' AND lower(value) IN ('iudeu construtor civil','ludeu construtor civil')");
 if(process.env.ADMIN_EMAIL&&process.env.ADMIN_PASSWORD){
  const email=process.env.ADMIN_EMAIL.toLowerCase().trim();
  const hash=await bcrypt.hash(process.env.ADMIN_PASSWORD,12);
  await pool.query('INSERT INTO admin_users(email,password_hash) VALUES($1,$2) ON CONFLICT(email) DO NOTHING',[email,hash]);
 }
}
function auth(req,res,next){try{const token=(req.headers.authorization||'').replace(/^Bearer /,'');const data=jwt.verify(token,JWT_SECRET);req.admin=data;next();}catch(e){res.status(401).json({error:'Sessão expirada. Entre novamente.'});}}
app.get('/api/health',async(req,res)=>{try{await pool.query('SELECT 1');res.json({ok:true,database:'connected'});}catch(e){res.status(503).json({ok:false,database:'error'});}});
app.post('/api/auth/register',async(req,res)=>{try{const email=String(req.body.email||'').toLowerCase().trim();const pass=String(req.body.password||'');if(!/^\S+@\S+\.\S+$/.test(email)||pass.length<10)return res.status(400).json({error:'Informe um e-mail válido e senha com pelo menos 10 caracteres.'});const c=await pool.query('SELECT COUNT(*)::int AS total FROM admin_users');if(c.rows[0].total>0)return res.status(403).json({error:'O cadastro inicial já foi realizado. Use a página de login.'});const hash=await bcrypt.hash(pass,12);const q=await pool.query('INSERT INTO admin_users(email,password_hash) VALUES($1,$2) ON CONFLICT(email) DO NOTHING RETURNING id,email',[email,hash]);if(!q.rowCount)return res.status(409).json({error:'Este e-mail já está cadastrado.'});const token=jwt.sign({id:q.rows[0].id,email},JWT_SECRET,{expiresIn:'12h'});res.status(201).json({token,email});}catch(e){res.status(500).json({error:'Não foi possível concluir o cadastro.'});}});
app.post('/api/auth/login',async(req,res)=>{try{const email=String(req.body.email||'').toLowerCase().trim();const pass=String(req.body.password||'');const q=await pool.query('SELECT id,email,password_hash FROM admin_users WHERE email=$1',[email]);if(!q.rowCount||!await bcrypt.compare(pass,q.rows[0].password_hash))return res.status(401).json({error:'E-mail ou senha incorretos.'});const token=jwt.sign({id:q.rows[0].id,email},JWT_SECRET,{expiresIn:'12h'});res.json({token,email});}catch(e){res.status(500).json({error:'Não foi possível entrar.'});}});
app.get('/api/services',async(req,res)=>{const q=await pool.query('SELECT id,title,category,description,pricing_unit,price,estimated_days,work_type FROM services WHERE active=true ORDER BY created_at DESC');res.json(q.rows);});
app.get('/api/media',async(req,res)=>{const q=await pool.query('SELECT id,service_id,media_type,file_url,caption FROM media ORDER BY created_at DESC');res.json(q.rows);});
app.get('/api/media/:id',async(req,res)=>{const q=await pool.query('SELECT file_data,mime_type FROM media WHERE id=$1',[req.params.id]);if(!q.rowCount||!q.rows[0].file_data)return res.sendStatus(404);res.set('Content-Type',q.rows[0].mime_type||'application/octet-stream');res.set('Cache-Control','public, max-age=86400');res.send(q.rows[0].file_data);});
app.get('/api/settings',async(req,res)=>{const q=await pool.query('SELECT key,value FROM site_settings');res.json(Object.fromEntries(q.rows.map(x=>[x.key,x.value])));});
app.get('/api/site-assets',async(req,res)=>{const q=await pool.query('SELECT asset_key FROM site_assets');res.json(Object.fromEntries(q.rows.map(x=>[x.asset_key,'/api/site-assets/'+x.asset_key])));});
app.get('/api/site-assets/:key',async(req,res)=>{if(!['logo','banner'].includes(req.params.key))return res.sendStatus(404);const q=await pool.query('SELECT file_data,mime_type FROM site_assets WHERE asset_key=$1',[req.params.key]);if(!q.rowCount)return res.sendStatus(204);res.set('Content-Type',q.rows[0].mime_type);res.set('Cache-Control','public, max-age=300');res.send(q.rows[0].file_data);});
app.post('/api/messages',async(req,res)=>{const {name,phone,message}=req.body||{};if(!name||!phone||!message)return res.status(400).json({error:'Preencha nome, telefone e mensagem.'});await pool.query('INSERT INTO customer_messages(name,phone,message) VALUES($1,$2,$3)',[String(name).slice(0,120),String(phone).slice(0,40),String(message).slice(0,3000)]);res.json({ok:true});});
app.use('/api/admin',auth);
app.get('/api/admin/services',async(req,res)=>{const q=await pool.query('SELECT * FROM services ORDER BY created_at DESC');res.json(q.rows);});
app.post('/api/admin/services',async(req,res)=>{try{const b=req.body;const q=await pool.query('INSERT INTO services(title,category,description,pricing_unit,price,estimated_days,work_type,active) VALUES($1,$2,$3,$4,$5,$6,$7,true) RETURNING *',[b.title,b.category||'Construção civil',b.description,b.pricing_unit||'serviço',b.price||null,b.estimated_days||null,b.work_type||'completo']);res.json(q.rows[0]);}catch(e){res.status(400).json({error:'Confira os campos do serviço.'});}});
app.put('/api/admin/services/:id',async(req,res)=>{const b=req.body;const q=await pool.query('UPDATE services SET title=$1,category=$2,description=$3,pricing_unit=$4,price=$5,estimated_days=$6,work_type=$7,active=$8,updated_at=now() WHERE id=$9 RETURNING *',[b.title,b.category,b.description,b.pricing_unit,b.price||null,b.estimated_days||null,b.work_type,b.active!==false,req.params.id]);if(!q.rowCount)return res.sendStatus(404);res.json(q.rows[0]);});
app.delete('/api/admin/services/:id',async(req,res)=>{await pool.query('DELETE FROM services WHERE id=$1',[req.params.id]);res.json({ok:true});});
app.post('/api/admin/media',upload.single('file'),async(req,res)=>{try{if(!req.file)return res.status(400).json({error:'Selecione uma imagem ou vídeo permitido.'});const type=req.file.mimetype.startsWith('video/')?'video':'image';const q=await pool.query('INSERT INTO media(service_id,media_type,file_url,caption,file_data,mime_type,original_name) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,service_id,media_type,caption,file_url',[req.body.service_id||null,type,'/api/media/'+ 'pending',req.body.caption||'',req.file.buffer,req.file.mimetype,req.file.originalname]);const id=q.rows[0].id;await pool.query('UPDATE media SET file_url=$1 WHERE id=$2',['/api/media/'+id,id]);res.json({...q.rows[0],id,file_url:'/api/media/'+id});}catch(e){res.status(400).json({error:'Falha ao salvar arquivo. Tente um arquivo menor.'});}});
app.delete('/api/admin/media/:id',async(req,res)=>{await pool.query('DELETE FROM media WHERE id=$1',[req.params.id]);res.json({ok:true});});
app.put('/api/admin/settings',async(req,res)=>{const allowed=['professional_name','whatsapp','instagram','facebook','bio'];for(const key of allowed){if(req.body[key]!==undefined)await pool.query('INSERT INTO site_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()',[key,String(req.body[key]).slice(0,2000)]);}res.json({ok:true});});
app.post('/api/admin/site-assets/:key',upload.single('file'),async(req,res)=>{try{if(!['logo','banner'].includes(req.params.key))return res.status(400).json({error:'Tipo de imagem inválido.'});if(!req.file||!req.file.mimetype.startsWith('image/'))return res.status(400).json({error:'Selecione um arquivo de imagem.'});await pool.query('INSERT INTO site_assets(asset_key,file_data,mime_type,original_name,updated_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT(asset_key) DO UPDATE SET file_data=EXCLUDED.file_data,mime_type=EXCLUDED.mime_type,original_name=EXCLUDED.original_name,updated_at=now()',[req.params.key,req.file.buffer,req.file.mimetype,req.file.originalname]);res.json({ok:true,url:'/api/site-assets/'+req.params.key});}catch(e){console.error('Falha no upload de identidade visual:',e);res.status(400).json({error:e.message||'Não foi possível salvar a imagem.'});}});
app.delete('/api/admin/site-assets/:key',async(req,res)=>{if(!['logo','banner'].includes(req.params.key))return res.status(400).json({error:'Tipo inválido.'});await pool.query('DELETE FROM site_assets WHERE asset_key=$1',[req.params.key]);res.json({ok:true});});
app.get('/api/admin/messages',async(req,res)=>{const q=await pool.query('SELECT * FROM customer_messages ORDER BY created_at DESC LIMIT 200');res.json(q.rows);});
app.get('/admin-login.html',(req,res)=>res.sendFile(path.join(__dirname,'public','admin-login.html')));
app.get('/painel.html',(req,res)=>res.sendFile(path.join(__dirname,'public','painel.html')));
app.use((err,req,res,next)=>{console.error('Erro HTTP:',err);if(err instanceof multer.MulterError)return res.status(err.code==='LIMIT_FILE_SIZE'?413:400).json({error:err.code==='LIMIT_FILE_SIZE'?'Arquivo excede o limite de 40 MB.':'Falha ao processar o arquivo enviado.'});res.status(500).json({error:'Erro interno do servidor.'});});
init().then(()=>app.listen(PORT,()=>console.log('Ildeu Construtor Civil ativo na porta '+PORT))).catch(e=>{console.error('Falha ao iniciar:',e);process.exit(1);});
