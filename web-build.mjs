import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
mkdirSync('public',{recursive:true});for(const [src,dest] of [['track.html','track.html'],['track.js','track.js'],['form.html','index.html'],['staff.html','staff.html'],...['app.css','desk.css','form.js','staff.js'].map(x=>[x,x]),['node_modules/@supabase/supabase-js/dist/umd/supabase.js','supabase.js']])copyFileSync(src,'public/'+dest);
writeFileSync('public/config.json',JSON.stringify({url:'https://your-project-ref.supabase.co',key:process.env.SUPABASE_PUBLISHABLE_KEY}));
