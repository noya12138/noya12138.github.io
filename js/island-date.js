/* Date.UTC treats years 0..99 as 1900..1999. The island has an
 * astronomical Gregorian epoch at year zero, so use setUTCFullYear. */
export function utcDate(year,month=0,day=1,hour=0,minute=0){
 const d=new Date(0);d.setUTCFullYear(year,month,day);d.setUTCHours(hour,minute,0,0);return d.getTime();
}
export function formatYear(year){return year<0?"-"+String(-year).padStart(4,"0"):String(year).padStart(4,"0");}
