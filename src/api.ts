import { GraphQLClient, gql } from 'graphql-request';

const DIGITRANSIT_ENDPOINT =
  'https://api.digitransit.fi/routing/v2/waltti/gtfs/v1';

const nearbyStopsQuery = gql`
  query NearbyStops($lat: Float!, $lon: Float!) {
    nearest(lat: $lat, lon: $lon, maxDistance: 800, filterByPlaceTypes: STOP) {
      edges {
        node {
          place {
            ... on Stop {
              gtfsId
              name
              lat
              lon
            }
          }
          distance
        }
      }
    }
  }
`;

const stopDeparturesQuery = gql`
  query StopDepartures($stopId: String!) {
    stop(id: $stopId) {
      gtfsId
      name
      stoptimesWithoutPatterns(numberOfDepartures: 12) {
        scheduledDeparture
        realtimeDeparture
        departureDelay
        realtime
        headsign
        trip {
          route {
            shortName
          }
        }
      }
    }
  }
`;

type NearbyStopsResponse = {
  nearest: {
    edges: Array<{
      node: {
        place: {
          gtfsId: string;
          name: string;
          lat: number;
          lon: number;
        } | null;
        distance: number;
      };
    }>;
  };
};

type StopDeparturesResponse = {
  stop: {
    gtfsId: string;
    name: string;
    stoptimesWithoutPatterns: Departure[];
  } | null;
};

export type NearbyStop = {
  gtfsId: string;
  name: string;
  lat: number;
  lon: number;
  distance: number;
};

export type Departure = {
  scheduledDeparture: number;
  realtimeDeparture: number;
  departureDelay: number;
  realtime: boolean;
  headsign: string;
  trip: {
    route: {
      shortName: string;
    } | null;
  } | null;
};

function getClient() {
  const key = process.env.EXPO_PUBLIC_DIGITRANSIT_KEY;
  if (!key) {
    throw new Error('API_KEY_MISSING');
  }

  return new GraphQLClient(DIGITRANSIT_ENDPOINT, {
    headers: {
      'digitransit-subscription-key': key,
    },
  });
}

export async function fetchNearbyStops(lat: number, lon: number) {
  const client = getClient();
  const data = await client.request<NearbyStopsResponse>(nearbyStopsQuery, {
    lat,
    lon,
  });

  return data.nearest.edges
    .map((edge) => {
      const place = edge.node.place;
      if (!place) {
        return null;
      }

      return {
        gtfsId: place.gtfsId,
        name: place.name,
        lat: place.lat,
        lon: place.lon,
        distance: edge.node.distance,
      };
    })
    .filter((stop): stop is NearbyStop => stop !== null);
}

export async function fetchStopDepartures(stopId: string) {
  const client = getClient();
  const data = await client.request<StopDeparturesResponse>(stopDeparturesQuery, {
    stopId,
  });

  if (!data.stop) {
    return null;
  }

  return data.stop;
}

export function secondsFromMidnightToHHMM(seconds: number) {
  const normalized = ((seconds % 86400) + 86400) % 86400;
  const hours = Math.floor(normalized / 3600);
  const minutes = Math.floor((normalized % 3600) / 60);
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return `${hh}:${mm}`;
}
