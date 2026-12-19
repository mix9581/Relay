/** CSS decorations cross block boundaries without appearing on each child's
 * computed style. Cache only within a single observation, never across reads. */
export function literalStyle(el:HTMLElement,style=getComputedStyle(el)){
 return Number(style.opacity)>=0.1&&!el.matches('s,del,strike,sub,sup')&&!style.textDecorationLine.includes('line-through')&&
  !/^(?:super|sub)$/u.test(style.verticalAlign)&&!(Math.abs(parseFloat(style.verticalAlign))>0)&&
  !/['"](?:sups|subs)['"]/u.test(style.fontFeatureSettings)&&
  !/^(?:super|sub)$/u.test(style.getPropertyValue('font-variant-position'))
}

/** A browser can expose a zero-alpha digit in both innerText and textContent. */
export function readableInk(style:CSSStyleDeclaration){
 for(const color of [style.color,style.webkitTextFillColor]){
  const alpha=color.match(/(?:^rgba\(.+,\s*|\/\s*)([\d.]+)(%?)\)$/u)
  if(alpha&&Number(alpha[1])<(alpha[2]?10:0.1))return false
 }
 return true
}

export function literalScope(){
 const cache=new WeakMap<HTMLElement,boolean>()
 return (el:HTMLElement)=>{
  const chain:HTMLElement[]=[]
  let valid=true
  for(let node:HTMLElement|null=el;node;node=node.parentElement){
   const known=cache.get(node)
   if(known!==undefined){valid=known;break}
   if(chain.length>64)return false
   chain.push(node)
   if(!literalStyle(node)){valid=false;break}
  }
  for(const item of chain)cache.set(item,valid)
  return valid
 }
}
