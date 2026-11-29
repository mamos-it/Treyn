# Treyn

Treyn è una mappa live per osservare le corse ferroviarie disponibili in Italia, i ritardi e gli avvisi sulla circolazione. Le posizioni dei feed Trenitalia e Italo sono **stime**: la mappa mostra provenienza, ora del dato e incertezza indicativa.

## Avvio rapido

Requisiti: Docker Desktop con Docker Compose. Nessuna API key o servizio a pagamento.

```bash
cd <cartella-del-repository>
cp .env.example .env
# Imposta BUSONE_CLIENT in .env con il nome dell'app e un contatto, come richiesto da BusOne.
docker compose up --build -d
```

Apri <http://localhost:3000>. Il primo caricamento degli orari GTFS può richiedere alcuni minuti; le corse live iniziano ad apparire anche durante l'importazione. `docker compose logs -f collector` mostra l'avanzamento. I dati e lo storico sono nel volume Docker `rail-dashboard_rail_db`.

Per lavorare sull'interfaccia senza database: `npm ci` e `npm run dev:demo`. La modalità demo (`TREYN_DEMO=1`) serve dati sintetici plausibili da `lib/demo.ts`; non usarla in produzione. Il tema chiaro/scuro segue il sistema e si cambia dal pulsante in alto a destra.

Per lo sviluppo senza container applicativi: `docker compose up -d db`, `npm ci`, `npm run collector` e, in un altro terminale, `npm run dev`. Il database usa la porta 5432, la web app la 3000.

## Licenze

Il codice originale del progetto è distribuito con licenza [MIT](LICENSE). I dati e i componenti di terzi conservano le rispettive licenze: la panoramica ferroviaria deriva da OpenStreetMap (ODbL, © contributori OpenStreetMap), i capoluoghi derivano da GeoNames (CC BY 4.0), i profili territoriali da Natural Earth (pubblico dominio) e il worker MapLibre incluso in `public/` è BSD-3-Clause (testo in [LICENSE.maplibre.txt](LICENSE.maplibre.txt)). I feed live restano soggetti alle condizioni dei rispettivi fornitori, descritte sotto; la licenza MIT del codice non concede diritti aggiuntivi sui loro dati.

## Fonti e limiti

- [BusOne Trenitalia](https://proxy.busone.app/trenitalia/), [Italo](https://proxy.busone.app/italo/) e [STA Alto Adige](https://proxy.busone.app/sta/) forniscono GTFS statico, aggiornamenti delle corse e posizioni. La dashboard mostra le posizioni come stime; per STA importa soltanto le linee GTFS con `route_type=2` (ferrovia). Il collector scarica i feed live ogni 20 secondi; la frequenza effettiva delle osservazioni dipende dalle fonti. I connettori sono in `collector/sources.ts`.
- I binari compaiono soltanto se il feed GTFS indica un binario programmato o GTFS Realtime comunica un `assigned_stop_id` riconducibile a un binario. La velocità recente è la distanza lungo la forma GTFS della corsa fra due posizioni del feed, divisa per il tempo fra gli aggiornamenti. Il calcolo richiede punti vicini al percorso, avanzamento nel verso giusto, intervallo da 30 secondi a 10 minuti, velocità plausibile e geometria senza grandi lacune. Se manca una coppia valida può comparire la media del tratto precedente oppure la media **programmata** ottenuta da distanza e orario. Le posizioni Trenitalia e Italo del feed sono stime; nessuno di questi numeri è una velocità istantanea misurata. Dopo quattro minuti senza osservazioni il dettaglio non mostra più la velocità.
- [RFI Infomobilità](https://www.rfi.it/it/news-e-media/infomobilita.html) pubblica aggiornamenti e lavori. Il collector acquisisce testo e date di validità; collega un tratto alla mappa soltanto quando gli estremi coincidono con stazioni e tracciato e il segmento è breve (fino a 50 km). Gli avvisi estesi o ambigui restano nell'elenco senza geometria.
- Fino a zoom 6 la mappa privilegia il profilo dell'Italia e le città. Tra zoom 6 e 9 mostra una rete panoramica locale derivata solo da `railway=rail` e `railway=narrow_gauge` di OpenStreetMap; da zoom 9 interroga i segmenti OSM principali nel database. Binari di scalo, raccordi, siding, crossover e scambi non compaiono. Le forme GTFS restano disponibili per il percorso **stimato** della singola corsa selezionata: non vanno confuse con la posizione esatta del binario. Per rigenerare la rete panoramica dopo l'import OSM: `npx tsx scripts/export_rail_overview.ts` con `DATABASE_URL` impostato.
- Il profilo dell'Italia e i Paesi vicini sono da [Natural Earth](https://www.naturalearthdata.com/) (pubblico dominio); le coordinate di 119 capoluoghi, comprese le sedi condivise e quelle delle province sarde del 2026, provengono dall'estratto italiano [GeoNames](https://www.geonames.org/) (CC BY 4.0), integrato con l'[assetto territoriale ISTAT](https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/). Sono file locali in `public/data/`: la mappa non dipende da server di tile pubblici. Per rigenerarli: scarica `ne_10m_admin_0_countries.geojson` e `IT.zip`, poi esegui `python3 scripts/build_geography.py countries.geojson IT.zip`.
- A zoom ravvicinato ogni corsa ha un'icona con un solo treno. Le sagome distinguono alta velocità, Intercity e regionali; l'accento colorato indica il ritardo. Il pulsante `3D` inclina la mappa e mostra modelli tridimensionali, selezionabili anche in questa vista. Quando la posizione è abbastanza vicina a una linea, l'icona viene proiettata sul tracciato: per la corsa selezionata prevale il percorso GTFS ordinato nel senso di marcia, per le altre il binario OSM più vicino con direzione scelta dal feed. Questo allineamento è **visivo e indicativo**, non identifica il binario fisico occupato. La scheda mostra un'anteprima 3D della **categoria**: il feed non identifica con certezza il modello fisico o una fotografia della composizione, quindi non attribuiamo immagini di un convoglio specifico. Fra due osservazioni fresche e plausibili il treno si muove in modo progressivo; per la corsa selezionata segue la forma della traccia GTFS quando entrambe le posizioni sono vicine a essa. L'animazione è una **interpolazione visiva di posizioni stimate**, non una localizzazione GPS continua. Si ferma quando il dato è vecchio o lo spostamento è incoerente.
- Quando più corse si trovano entro circa 400 m da una stazione, la mappa le riunisce in un badge cliccabile. Il pannello distingue le posizioni vicine, anche stimate, dal tabellone di arrivi e partenze recenti. Ogni riga apre il treno; il binario è mostrato soltanto se presente nel feed.
- La scheda del treno deduce il tratto corrente proiettando la posizione sulla forma GTFS e confrontandola con le distanze delle fermate. Le fermate superate e la prossima sono etichettate come stime. Se posizione, forma o distanze non sono affidabili, la scheda non attribuisce un avanzamento arbitrario.
- Se manca una posizione ma sono stati osservati due passaggi consecutivi, il collector può proiettare il treno dal secondo passaggio usando la velocità media del tratto precedente. La proiezione dura al massimo tre minuti, resta prima della fermata seguente e viene indicata come stima a bassa confidenza.
- Gli orari previsti alle fermate sono calcolati dall'orario GTFS e dal ritardo GTFS Realtime della singola fermata. Questo evita uno scarto di fuso che alcuni timestamp del feed possono mostrare nel giorno del cambio d'ora; l'orario programmato resta indicato tra parentesi.
- Le informazioni possono essere incomplete, ritardate o indisponibili. Il numero “treni osservati” conta solo le corse presenti nei feed recenti. Per Trenitalia e per altri feed BusOne l'uso gratuito previsto è personale/non commerciale, con attribuzione; controlla nuovamente le condizioni prima di un uso diverso.

## Rete OSM locale (facoltativa)

Per aggiungere i segmenti ferroviari dell'estratto italiano di OpenStreetMap:

1. Scarica `italy-latest.osm.pbf` da [Geofabrik](https://download.geofabrik.de/europe/italy.html) nella cartella `data/` del progetto (circa 2,2 GB a ottobre 2026).
2. Esegui `docker compose --profile import run --build --rm osm-network`.

L'importazione popola `osm_rail_segments` e richiede memoria e tempo perché legge l'estratto nazionale. Il percorso evidenziato è quello programmato/stimato della corsa.

## API locale

| Endpoint | Contenuto |
| --- | --- |
| `/api/trains?bbox=6,35,19,48&q=&operator=&category=&status=` | Corse osservate nell'area |
| `/api/trains/{id}` | Dettaglio, fermate, percorso e avanzamento stimato |
| `/api/stations?bbox=6,35,19,48` | Corse vicine alle stazioni nella zona visibile |
| `/api/stations/board?lon=11.342&lat=44.506` | Arrivi, partenze e binari disponibili di una stazione |
| `/api/network?bbox=6,35,19,48&zoom=6` | Geometrie ferroviarie semplificate |
| `/api/incidents` | Avvisi RFI e geometrie quando affidabili |
| `/api/coverage` | Stato e ultima acquisizione delle fonti |
| `/api/metrics` | Conteggi osservati e storico fino a 30 giorni |
| `/api/stream` | Server-Sent Events per aggiornare la UI |

I timestamp API sono UTC ISO 8601; l'interfaccia visualizza gli orari italiani. Gli identificativi corsa includono fonte, `trip_id` e data di servizio, così lo stesso numero può ricomparire in giorni diversi.

## Verifica

```bash
npm test
npm run typecheck
npm run build
```

Controlli manuali consigliati: seleziona una corsa sulla mappa e confronta orari/ritardo con ViaggiaTreno; verifica i titoli degli avvisi su RFI; prova mappa, ricerca e pannello su desktop e mobile. Per eliminare lo storico locale: `docker compose down -v` (questa operazione cancella il volume del database).

## Pubblicazione futura

Il collector deve restare in esecuzione; una sola funzione serverless su Vercel non sostituisce quel processo. La web app può essere ospitata separatamente, purché abbia accesso al database e al collector. Prima della pubblicazione servono autenticazione o rate limiting dell'API locale, un host persistente per il collector e una nuova verifica delle licenze delle fonti.
