import {publicTerm,publicWords} from './public-search.js'

export const helpTitle=/帮助中心|帮助文档|(?:用户|使用|操作)手册|(?:产品|技术|开发者?)文档|文档中心|\b(?:help cent(?:er|re)|documentation|user manual|knowledge base)\b/iu
export const helpEndpoint=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:(?:docs?|support|help|manual|knowledge)\/)?(?:search|lookup)(?:\.html?)?\/?$/i
export const helpCaption=/^(?:(?:请)?(?:输入)?(?:搜索|检索)?关键[词字](?:搜[索寻]|查找|查询|检索)?|(?:站内)?(?:搜索|检索)(?:文档|帮助|手册)?|(?:enter )?keywords?|search(?: (?:the )?(?:docs|documentation|help|manual|knowledge base))?)[. …]*$/iu

export const queryName=/^(?:q|query|search|keywords?|search_word)$/i
export function safeHelpHeading(text:string){
 return publicWords(text.replace(/用户手册|\buser manual\b/gi,''))
}
export function helpTerm(value:unknown):value is string{
 return typeof value==='string'&&value.length>=2&&value.length<=60&&value===value.trim()&&publicTerm(value)
}
export const absent=/未(?:能)?(?:查|搜|找)到|没有(?:相关|任何|匹配|找到)|暂无(?:相关|结果|匹配)|(?:搜索结果|查找结果|匹配结果|查询结果|检索结果|相关结果|results?)[^\n]{0,96}[(（【\[]\s*[0０]+\s*(?:条|篇|项|个|份|results?|matches?|articles?)?\s*[)）】\]]|(?:^|\n|共|找到|搜索到)\s*0\s*(?:篇|条|项|个|份)|(?:结果|命中)\s*[:：]?\s*0(?!\d)|\b(?:no (?:matching )?(?:results?|articles?|matches)|0 (?:results?|articles?|matches))\b/iu
export const unrelated=/^(?:为你推荐|你可能感兴趣的(?:内容|文章)|猜你[可能喜欢]+|热门(?:推荐|文章|搜索)|相关推荐|推荐(?:文章|阅读|内容)|常见搜索|历史搜索|广告|赞助|sponsored|related articles|recommended|popular searches|trending|promoted)\s*[:：]?$/iu
