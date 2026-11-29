type TimedStop={shapeDistanceMeters:number|null;scheduledArrival?:string|null;scheduledDeparture?:string|null};

function seconds(clock:string|null|undefined):number|null{
  const m=clock?.match(/^(\d+):(\d{2}):(\d{2})$/);
  return m?Number(m[1])*3600+Number(m[2])*60+Number(m[3]):null;
}

/** Timetable average over the last completed stop-to-stop segment, never an instantaneous speed. */
export function plannedPreviousSegmentAverage(stops:TimedStop[],fraction:number|null):number|null{
  const total=stops.at(-1)?.shapeDistanceMeters;
  if(fraction===null||total==null||total<=0||stops.length<3)return null;
  const distance=Math.max(0,Math.min(1,fraction))*total;
  let passed=0;
  for(let i=1;i<stops.length;i++){
    const d=stops[i].shapeDistanceMeters;
    if(d!=null&&d<=distance+250)passed=i;
  }
  if(passed<1)return null;
  const a=stops[passed-1],b=stops[passed];
  const start=seconds(a.scheduledDeparture||a.scheduledArrival);
  const end=seconds(b.scheduledArrival||b.scheduledDeparture);
  const meters=(b.shapeDistanceMeters??NaN)-(a.shapeDistanceMeters??0);
  if(start===null||end===null||!Number.isFinite(meters)||end-start<60)return null;
  const kmh=meters/(end-start)*3.6;
  return kmh>=5&&kmh<=300?Math.round(kmh):null;
}
