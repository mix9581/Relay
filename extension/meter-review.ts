import {sameMeter,type MeterQuote} from '../shared/metered.js'

// Only the opaque revision crosses the extension boundary. A new document,
// original-site edit or newly observed price invalidates the earlier review.
export class MeterReview {
 private bound?:{quote:MeterQuote;key:string}
 clear(){this.bound=undefined}
 observe(quote?:MeterQuote){
  if(!quote){this.clear();return}
  if(this.bound&&sameMeter(this.bound.quote,quote))return this.bound.key
  this.bound={quote:{...quote},key:crypto.randomUUID()}
  return this.bound.key
 }
 consume(key:string,quote:MeterQuote){
  const prior=this.bound
  this.clear()
  return !!prior&&prior.key===key&&sameMeter(prior.quote,quote)
 }
}
