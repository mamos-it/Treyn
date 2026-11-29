type Line = {type:"LineString";coordinates:number[][]};
type MultiLine = {type:"MultiLineString";coordinates:number[][][]};

function kilometers(a:number[],b:number[]) {
  const radians=Math.PI/180;
  const dLat=(b[1]-a[1])*radians,dLon=(b[0]-a[0])*radians;
  const h=Math.sin(dLat/2)**2+Math.cos(a[1]*radians)*Math.cos(b[1]*radians)*Math.sin(dLon/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(h)));
}

/** Sparse or disconnected GTFS shapes can contain long straight chords. */
export function splitLongGaps(geometry:Line,maxKilometers=20):Line|MultiLine {
  const parts:number[][][]=[];
  let part:number[][]=[];
  for(const point of geometry.coordinates) {
    if(part.length&&kilometers(part[part.length-1],point)>maxKilometers) {
      if(part.length>=2)parts.push(part);
      part=[];
    }
    part.push(point);
  }
  if(part.length>=2)parts.push(part);
  if(parts.length===1)return {type:"LineString",coordinates:parts[0]};
  return {type:"MultiLineString",coordinates:parts};
}
