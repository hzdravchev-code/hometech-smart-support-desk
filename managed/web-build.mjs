import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
mkdirSync('public',{recursive:true});for(const [src,dest] of [['form.html','index.html'],['staff.html','staff.html'],...['manager.html','manager.js','app.css','desk.css','form.js','staff.js'].map(x=>[x,x]),['node_modules/@supabase/supabase-js/dist/umd/supabase.js','supabase.js']])copyFileSync(src,'public/'+dest);
writeFileSync('public/config.json',JSON.stringify({url:'https://your-project-ref.supabase.co',key:process.env.SUPABASE_PUBLISHABLE_KEY}));
