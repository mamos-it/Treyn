export type JourneyStop={name:string;shapeDistanceMeters:number|null};
export type JourneyProgress=
  | {kind:"unknown";reason:string}
  | {kind:"at";index:number;fraction:number}
  | {kind:"between";from:number;to:number;fraction:number;segmentFraction:number};

/** Locate a feed position on the full GTFS shape, then relate it to stop distances. */
export function journeyProgress(stops:JourneyStop[],fraction:number|null,offsetMeters:number|null,
  observedAt:string,status:string,confidence:string,now=Date.now()):JourneyProgress {
  if(status==="canceled")return {kind:"unknown",reason:"Corsa soppressa: nessun avanzamento disponibile."};
  if(fraction===null||offsetMeters===null||!Number.isFinite(fraction)||!Number.isFinite(offsetMeters))
    return {kind:"unknown",reason:"Posizione lungo il percorso non disponibile."};
  const age=now-new Date(observedAt).getTime();
  if(!Number.isFinite(age)||age>20*60_000||confidence==="stale")
    return {kind:"unknown",reason:"Ultima posizione troppo vecchia per indicare la fermata corrente."};
  if(offsetMeters>1200)return {kind:"unknown",reason:"Posizione troppo distante dal percorso programmato."};
  const last=stops.at(-1)?.shapeDistanceMeters;
  if(stops.length<2||last===null||last===undefined||last<=0||stops.slice(1).some(s=>s.shapeDistanceMeters===null))
    return {kind:"unknown",reason:"Distanze delle fermate non disponibili."};
  // GTFS importers often encode shape_dist_traveled=0 at the origin as null.
  const distances=stops.map((s,i)=>i===0?(s.shapeDistanceMeters??0):s.shapeDistanceMeters as number);
  if(distances.some((d,i)=>i>0&&d<distances[i-1]))return {kind:"unknown",reason:"Sequenza delle fermate non coerente."};
  const meters=Math.max(0,Math.min(1,fraction))*last;
  let nearest=0;
  for(let i=1;i<distances.length;i++)if(Math.abs(meters-distances[i])<Math.abs(meters-distances[nearest]))nearest=i;
  if(Math.abs(meters-distances[nearest])<=250)return {kind:"at",index:nearest,fraction};
  let from=0;
  while(from<distances.length-2&&meters>=distances[from+1])from++;
  const to=from+1;
  const span=distances[to]-distances[from];
  return {kind:"between",from,to,fraction,segmentFraction:span>0?Math.max(0,Math.min(1,(meters-distances[from])/span)):0};
}
