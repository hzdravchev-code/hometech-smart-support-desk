import {franc} from 'franc-min';
export function detectLanguage(text){
 const primary=franc(text,{minLength:10});
 return {deu:'de',eng:'en',bul:'bg'}[primary]||null;
}
