CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS car_position (
    simulation_id UUID,
    car_id INT,
    time TIMESTAMPTZ,
    x DOUBLE PRECISION,
    y DOUBLE PRECISION,
    speed DOUBLE PRECISION,
    length DOUBLE PRECISION
);

SELECT create_hypertable('car_position', 'time', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS traffic_light_state (
    simulation_id UUID,
    time TIMESTAMPTZ,
    x DOUBLE PRECISION,
    y DOUBLE PRECISION,
    xg DOUBLE PRECISION[],
    yg DOUBLE PRECISION[]
);

SELECT create_hypertable('traffic_light_state', 'time', if_not_exists => TRUE);