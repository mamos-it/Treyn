/** GTFS clock time plus a GTFS-RT stop delay. Independent of DST offsets in epoch predictions. */
export function delayedClockTime(clock:string,delaySeconds:number):string|null {
  const match=clock.match(/^(\d{1,2}):(\d{2})/);
  if(!match)return null;
  const minutes=Number(match[1])*60+Number(match[2])+Math.round(delaySeconds/60);
  if(!Number.isFinite(minutes))return null;
  const day=Math.floor(minutes/1440),within=((minutes%1440)+1440)%1440;
  return `${String(Math.floor(within/60)).padStart(2,"0")}:${String(within%60).padStart(2,"0")}${day>0?` +${day}g`:day<0?` ${day}g`:""}`;
}
