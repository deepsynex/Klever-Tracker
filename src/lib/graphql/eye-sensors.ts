/**
 * EYE (Bluetooth temperature/humidity) sensor readings: the newest reading of each of a vehicle's
 * sensors, and a sensor's history (newest first, paginated). Only `ble_temperature_humidity` sensors
 * have readings; other types return `latestReading: null`. Permission: live-position → view.
 * `recordedAt` is UTC without a zone; `from` / `to` must carry one.
 */

export type EyeReading = {
  recordedAt: string;
  temperatureC: number | null;
  humidityPct: number | null;
  /** Millivolts: 3110 = 3.11 V. */
  batteryVoltageMv: number | null;
  lowBattery: boolean | null;
  movement: boolean | null;
  magnet?: boolean | null;
};

export type EyeSensor = {
  id: string;
  label: string | null;
  sensorType: string;
  lowLimit: number | null;
  highLimit: number | null;
  latestReading: EyeReading | null;
};

export const VEHICLE_EYE_SENSORS = /* GraphQL */ `
  query VehicleEyeSensors($id: ID!) {
    vehicle(id: $id) {
      id
      sensors {
        id
        label
        sensorType
        lowLimit
        highLimit
        latestReading {
          recordedAt
          temperatureC
          humidityPct
          batteryVoltageMv
          lowBattery
          movement
          magnet
        }
      }
    }
  }
`;
export type VehicleEyeSensorsResult = { vehicle: { id: string; sensors: EyeSensor[] } | null };

export const SENSOR_READINGS = /* GraphQL */ `
  query SensorReadings($vehicleSensorId: ID!, $from: String!, $to: String!, $first: Int!, $page: Int) {
    sensorReadings(vehicleSensorId: $vehicleSensorId, from: $from, to: $to, first: $first, page: $page) {
      data {
        recordedAt
        temperatureC
        humidityPct
        batteryVoltageMv
        lowBattery
        movement
      }
      paginatorInfo {
        total
        lastPage
        hasMorePages
      }
    }
  }
`;
export type SensorReadingsResult = {
  sensorReadings: {
    data: EyeReading[];
    paginatorInfo: { total: number; lastPage: number; hasMorePages: boolean };
  };
};
