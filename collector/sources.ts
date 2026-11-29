export interface RailSource {
  id: string;
  name: string;
  staticUrl: string;
  positionsUrl: string;
  updatesUrl: string;
  statusUrl: string;
  positionKind: "estimated" | "measured";
  railRouteTypes?: string[];
}

const busOne = (id:string,name:string,positionKind:"estimated"|"measured"="estimated"):RailSource => ({
  id,name,positionKind,
  staticUrl:`https://proxy.busone.app/${id}/gtfs.zip`,
  positionsUrl:`https://proxy.busone.app/${id}/gtfs-rt/vehicle-positions.json`,
  updatesUrl:`https://proxy.busone.app/${id}/gtfs-rt/trip-updates.json`,
  statusUrl:`https://proxy.busone.app/${id}/status`,
});

const available:Record<string,RailSource> = {
  trenitalia:busOne("trenitalia","Trenitalia"),
  italo:busOne("italo","Italo"),
  sta:{...busOne("sta","STA Alto Adige"),railRouteTypes:["2"]},
};

export const sources = (process.env.RAIL_OPERATORS ?? "trenitalia,italo,sta")
  .split(",").map(s=>s.trim().toLowerCase()).filter(Boolean)
  .map(id=>available[id]).filter((s):s is RailSource=>Boolean(s));

export function sourceHeaders():HeadersInit {
  return {
    "X-BusOne-Client":process.env.BUSONE_CLIENT ?? "Rail Dashboard personal prototype (contact: local-user)",
    "X-BusOne-Use":process.env.BUSONE_USE ?? "personal",
    "User-Agent":"RailDashboardItalia/0.1 (personal local prototype)",
  };
}

export async function fetchSource(url:string):Promise<Response> {
  const response=await fetch(url,{headers:sourceHeaders(),signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}
