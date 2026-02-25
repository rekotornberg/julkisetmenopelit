import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Departure,
  fetchNearbyStops,
  fetchStopDepartures,
  NearbyStop,
  secondsFromMidnightToHHMM,
} from './src/api';

type ViewMode = 'stops' | 'departures';

type NextDepartureInfo = {
  stopId: string;
  minutes: number | null;
};

function getMinutesUntilDeparture(departureSeconds: number) {
  const now = new Date();
  const nowSeconds =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

  let diff = departureSeconds - nowSeconds;
  if (diff < 0) {
    diff += 86400;
  }

  return Math.floor(diff / 60);
}

function getReadableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  if (message.includes('API_KEY_MISSING')) {
    return 'API key puuttuu. Lisää .env-tiedostoon EXPO_PUBLIC_DIGITRANSIT_KEY.';
  }

  return `Verkko/API virhe: ${message}`;
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('stops');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stops, setStops] = useState<NearbyStop[]>([]);
  const [selectedStop, setSelectedStop] = useState<NearbyStop | null>(null);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [nextDepartureInfo, setNextDepartureInfo] = useState<NextDepartureInfo | null>(
    null
  );

  useEffect(() => {
    loadStops();
  }, []);

  async function loadStops() {
    setLoading(true);
    setError(null);
    setViewMode('stops');

    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setError('Sijaintilupa evätty. Salli sijainti, jotta pysäkit voidaan hakea.');
        return;
      }

      const location = await Location.getCurrentPositionAsync({});
      const nearbyStops = await fetchNearbyStops(
        location.coords.latitude,
        location.coords.longitude
      );

      setStops(nearbyStops);

      if (nearbyStops.length > 0) {
        const firstStop = nearbyStops[0];
        const stopData = await fetchStopDepartures(firstStop.gtfsId);

        if (stopData && stopData.stoptimesWithoutPatterns.length > 0) {
          const next = stopData.stoptimesWithoutPatterns[0];
          const departureSeconds = next.realtime
            ? next.realtimeDeparture
            : next.scheduledDeparture;

          setNextDepartureInfo({
            stopId: firstStop.gtfsId,
            minutes: getMinutesUntilDeparture(departureSeconds),
          });
        } else {
          setNextDepartureInfo({ stopId: firstStop.gtfsId, minutes: null });
        }
      } else {
        setNextDepartureInfo(null);
      }
    } catch (e) {
      setError(getReadableError(e));
    } finally {
      setLoading(false);
    }
  }

  async function openStop(stop: NearbyStop) {
    setSelectedStop(stop);
    setDepartures([]);
    setLoading(true);
    setError(null);
    setViewMode('departures');

    try {
      const stopData = await fetchStopDepartures(stop.gtfsId);

      if (!stopData) {
        setError('Pysäkin lähtöjä ei löytynyt.');
        return;
      }

      setDepartures(stopData.stoptimesWithoutPatterns);

      if (stopData.stoptimesWithoutPatterns.length > 0) {
        const next = stopData.stoptimesWithoutPatterns[0];
        const departureSeconds = next.realtime
          ? next.realtimeDeparture
          : next.scheduledDeparture;

        setNextDepartureInfo({
          stopId: stop.gtfsId,
          minutes: getMinutesUntilDeparture(departureSeconds),
        });
      } else {
        setNextDepartureInfo({ stopId: stop.gtfsId, minutes: null });
      }
    } catch (e) {
      setError(getReadableError(e));
    } finally {
      setLoading(false);
    }
  }

  function goBack() {
    setViewMode('stops');
    setError(null);
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {viewMode === 'stops' ? (
          <>
            <Text style={styles.title}>Lähimmät pysäkit</Text>
            <Text style={styles.subtitle}>Max etäisyys 800 m</Text>

            <Pressable style={styles.secondaryButton} onPress={loadStops}>
              <Text style={styles.secondaryButtonText}>Päivitä sijainti</Text>
            </Pressable>

            {loading && <ActivityIndicator style={styles.loader} />}
            {error && <Text style={styles.error}>{error}</Text>}

            {!loading && !error && stops.length === 0 && (
              <Text>Pysäkkejä ei löytynyt.</Text>
            )}

            {!loading && !error && stops.length > 0 && (
              <FlatList
                data={stops}
                keyExtractor={(item) => item.gtfsId}
                contentContainerStyle={styles.list}
                renderItem={({ item }) => {
                  const showNext = nextDepartureInfo?.stopId === item.gtfsId;

                  return (
                    <Pressable style={styles.card} onPress={() => openStop(item)}>
                      <Text style={styles.stopName}>{item.name}</Text>
                      <Text>{Math.round(item.distance)} m</Text>

                      {showNext && (
                        <Text style={styles.nextDeparture}>
                          {nextDepartureInfo?.minutes === null
                            ? 'Seuraavaa lähtöä ei löytynyt.'
                            : `Seuraava lähtö ${nextDepartureInfo.minutes} min päästä`}
                        </Text>
                      )}
                    </Pressable>
                  );
                }}
              />
            )}
          </>
        ) : (
          <>
            <Text style={styles.title}>{selectedStop?.name ?? 'Pysäkki'}</Text>
            <Text style={styles.subtitle}>Seuraavat lähdöt</Text>

            <Pressable style={styles.backButton} onPress={goBack}>
              <Text style={styles.backButtonText}>Takaisin</Text>
            </Pressable>

            {loading && <ActivityIndicator style={styles.loader} />}
            {error && <Text style={styles.error}>{error}</Text>}

            {!loading && !error && departures.length === 0 && (
              <Text>Lähtöjä ei löytynyt.</Text>
            )}

            {!loading && !error && departures.length > 0 && (
              <FlatList
                data={departures}
                keyExtractor={(_, index) => `${selectedStop?.gtfsId ?? 'stop'}-${index}`}
                contentContainerStyle={styles.list}
                renderItem={({ item }) => {
                  const departureSeconds = item.realtime
                    ? item.realtimeDeparture
                    : item.scheduledDeparture;

                  const timeText = secondsFromMidnightToHHMM(departureSeconds);
                  const shortName = item.trip?.route?.shortName ?? '?';
                  const headsign = item.headsign ?? '';
                  const status = item.realtime ? 'Nykyaika' : 'Aikataulu';
                  const delayMinutes =
                    item.departureDelay > 0 ? Math.round(item.departureDelay / 60) : 0;

                  return (
                    <View style={styles.card}>
                      <Text style={styles.departureMain}>
                        {timeText} | {shortName} | {headsign}
                      </Text>
                      <Text>
                        {status}
                        {delayMinutes > 0 ? ` (+${delayMinutes} min)` : ''}
                      </Text>
                    </View>
                  );
                }}
              />
            )}
          </>
        )}
      </View>
      <StatusBar style="auto" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: '#555',
    marginBottom: 10,
  },
  loader: {
    marginVertical: 16,
  },
  error: {
    color: '#b00020',
    marginBottom: 12,
  },
  list: {
    paddingBottom: 24,
    gap: 10,
  },
  card: {
    backgroundColor: '#f2f2f2',
    borderRadius: 8,
    padding: 12,
  },
  stopName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  nextDeparture: {
    marginTop: 6,
    fontWeight: '600',
  },
  backButton: {
    backgroundColor: '#1d4ed8',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginBottom: 12,
  },
  backButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  secondaryButton: {
    backgroundColor: '#e7e7e7',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginBottom: 10,
  },
  secondaryButtonText: {
    color: '#222',
    fontWeight: '600',
  },
  departureMain: {
    fontWeight: '600',
    marginBottom: 4,
  },
});
