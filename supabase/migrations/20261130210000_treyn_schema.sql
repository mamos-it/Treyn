-- Treyn schema for Supabase (generated from sql/schema.sql). PostGIS lives in the extensions schema.
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
SET search_path = public, extensions;

CREATE TABLE IF NOT EXISTS sources (
  id text PRIMARY KEY,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'starting',
  last_static_at timestamptz,
  last_realtime_at timestamptz,
  last_error text,
  observed_count integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stations (
  source_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  geom geometry(Point,4326),
  PRIMARY KEY(source_id,id)
);
CREATE INDEX IF NOT EXISTS stations_geom_idx ON stations USING gist(geom);

CREATE TABLE IF NOT EXISTS rail_shapes (
  source_id text NOT NULL,
  id text NOT NULL,
  geom geometry(LineString,4326) NOT NULL,
  PRIMARY KEY(source_id,id)
);
CREATE INDEX IF NOT EXISTS rail_shapes_geom_idx ON rail_shapes USING gist(geom);

CREATE TABLE IF NOT EXISTS osm_rail_segments (
  osm_id bigint PRIMARY KEY,
  railway text NOT NULL,
  service text,
  geom geometry(LineString,4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS osm_rail_segments_geom_idx ON osm_rail_segments USING gist(geom);

CREATE TABLE IF NOT EXISTS scheduled_trips (
  source_id text NOT NULL,
  id text NOT NULL,
  route_id text,
  train_number text,
  category text,
  destination text,
  origin text,
  shape_id text,
  stops jsonb NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY(source_id,id)
);
CREATE INDEX IF NOT EXISTS scheduled_trips_number_idx ON scheduled_trips(train_number);

CREATE TABLE IF NOT EXISTS live_trains (
  id text PRIMARY KEY,
  source_id text NOT NULL,
  trip_id text NOT NULL,
  service_date text NOT NULL,
  train_number text,
  category text,
  origin text,
  destination text,
  delay_seconds integer,
  status text NOT NULL DEFAULT 'running',
  position_kind text NOT NULL DEFAULT 'estimated',
  confidence text NOT NULL DEFAULT 'low',
  observed_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  position geometry(Point,4326),
  uncertainty_m integer,
  bearing double precision,
  speed_kmh double precision,
  speed_kind text,
  stops jsonb NOT NULL DEFAULT '[]'::jsonb,
  shape_id text,
  raw jsonb
);
CREATE INDEX IF NOT EXISTS live_trains_position_idx ON live_trains USING gist(position);
CREATE INDEX IF NOT EXISTS live_trains_source_idx ON live_trains(source_id, observed_at);
ALTER TABLE live_trains ADD COLUMN IF NOT EXISTS uncertainty_m integer;

CREATE TABLE IF NOT EXISTS train_snapshots (
  train_id text NOT NULL,
  observed_at timestamptz NOT NULL,
  source_id text NOT NULL,
  delay_seconds integer,
  position geometry(Point,4326),
  status text NOT NULL,
  PRIMARY KEY(train_id, observed_at)
);
CREATE INDEX IF NOT EXISTS train_snapshots_time_idx ON train_snapshots(observed_at DESC);

CREATE TABLE IF NOT EXISTS incidents (
  id text PRIMARY KEY,
  source_id text NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  url text NOT NULL,
  published_at timestamptz,
  valid_until timestamptz,
  observed_at timestamptz NOT NULL DEFAULT now(),
  affected_stations text[] NOT NULL DEFAULT '{}',
  geom geometry(LineString,4326)
);
CREATE INDEX IF NOT EXISTS incidents_geom_idx ON incidents USING gist(geom);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS valid_until timestamptz;

CREATE TABLE IF NOT EXISTS switches (
  osm_id bigint PRIMARY KEY,
  geom geometry(Point,4326) NOT NULL,
  name text,
  ref text
);
CREATE INDEX IF NOT EXISTS switches_geom_idx ON switches USING gist(geom);

CREATE TABLE IF NOT EXISTS junctions (
  source_id text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL,
  geom geometry(Point,4326) NOT NULL,
  PRIMARY KEY(source_id,name,kind)
);
CREATE INDEX IF NOT EXISTS junctions_geom_idx ON junctions USING gist(geom);

-- Daily per-train delay totals for the 30-day chart (compact: one row per train per day).
CREATE TABLE IF NOT EXISTS daily_trains (
  day date NOT NULL,
  train_id text NOT NULL,
  source_id text NOT NULL,
  delay_sum bigint NOT NULL DEFAULT 0,
  samples integer NOT NULL DEFAULT 0,
  PRIMARY KEY(day,train_id)
);

-- Treyn talks to Postgres directly as the owner. Close the auto-generated REST API: RLS on, no policies.
ALTER TABLE sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE rail_shapes ENABLE ROW LEVEL SECURITY;
ALTER TABLE osm_rail_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE live_trains ENABLE ROW LEVEL SECURITY;
ALTER TABLE train_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE switches ENABLE ROW LEVEL SECURITY;
ALTER TABLE junctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_trains ENABLE ROW LEVEL SECURITY;
