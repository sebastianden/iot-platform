import { useState, useEffect, ReactNode } from "react";
import DataCard from "../components/dataCard";
import Menu, { CustomRange } from "../components/menu";
import { AuthSession, fetchAuthSession } from "aws-amplify/auth";

export default function Home({ account }: { account?: ReactNode }) {
  const url = process.env.NEXT_PUBLIC_QUERY_API_URL;

  const [dateRange, setDateRange] = useState<string>("lastDay");
  const [device, setDevice] = useState<string>("core2");
  const [customRange, setCustomRange] = useState<CustomRange>({
    from: "",
    to: "",
  });
  const [data, setData] = useState([]);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    const getAuthSession = async () => {
      try {
        const session = await fetchAuthSession();
        setSession(session);
      } catch (error) {
        console.error("Error getting auth session", error);
        setSession(null);
      }
    };

    getAuthSession();
  }, []);

  useEffect(() => {
    const getUnixTimeRange = (): { from: number; to: number } | null => {
      const now = Date.now();
      switch (dateRange) {
        case "lastDay":
          return { from: now - 86400000, to: now }; // 24 * 60 * 60 * 1000
        case "lastWeek":
          return { from: now - 604800000, to: now }; // 7 * 24 * 60 * 60 * 1000
        case "last30Days":
          return { from: now - 2592000000, to: now }; // 30 * 24 * 60 * 60 * 1000
        case "custom":
          // Wait until both dates are set (a date input can be cleared)
          if (!customRange.from || !customRange.to) return null;
          // Whole days in local time, including the end date
          return {
            from: new Date(`${customRange.from}T00:00`).getTime(),
            to: new Date(`${customRange.to}T23:59:59.999`).getTime(),
          };
        default:
          return { from: 0, to: now };
      }
    };

    const fetchData = async (
      from: number,
      to: number,
      device: string,
      idToken: string
    ) => {
      try {
        const response = await fetch(
          `${url}?from=${from}&to=${to}&device=${device}`,
          {
            headers: new Headers({
              Authorization: idToken,
            }),
          }
        );
        const result = await response.json();
        setData(result.data);
        setFetchedAt(Date.now());
      } catch (error) {
        console.error("Error fetching data:", error);
      }
    };

    const range = getUnixTimeRange();

    // Get id token from the session and fetch data
    if (range && session && session.tokens && session.tokens.idToken) {
      const idToken = session.tokens.idToken.toString();
      fetchData(range.from, range.to, device, idToken);
    }
  }, [dateRange, customRange, device, session]);

  const temperature = data.map(({ temperature, timestamp }) => ({
    value: temperature,
    timestamp,
  }));

  const humidity = data.map(({ humidity, timestamp }) => ({
    value: humidity,
    timestamp,
  }));

  const pressure = data.map(({ pressure, timestamp }) => ({
    value: pressure,
    timestamp,
  }));

  const battery = data.map(({ battery, timestamp }) => ({
    value: battery,
    timestamp,
  }));

  const lastTimestamp: number | undefined = temperature.at(-1)?.timestamp;
  const lastReadingAge =
    lastTimestamp !== undefined && fetchedAt !== null
      ? fetchedAt - lastTimestamp
      : null;

  return (
    <div className="px-4 sm:px-6 pb-10">
      <main className="mx-auto max-w-300 flex flex-col gap-5">
        <Menu
          dateRange={dateRange}
          setDateRange={setDateRange}
          device={device}
          setDevice={setDevice}
          customRange={customRange}
          setCustomRange={setCustomRange}
          lastReadingAge={lastReadingAge}
        >
          {account}
        </Menu>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <DataCard
            data={temperature}
            measurement="Temperature"
            unit="°C"
            color={{ light: "#b15c00", dark: "#ff9e64" }}
            decimals={1}
          />
          <DataCard
            data={humidity}
            measurement="Humidity"
            unit="%"
            color={{ light: "#2e7de9", dark: "#7aa2f7" }}
          />
          <DataCard
            data={pressure}
            measurement="Pressure"
            unit="hPa"
            color={{ light: "#9854f1", dark: "#bb9af7" }}
          />
          <DataCard
            data={battery}
            measurement="Battery"
            unit="%"
            color={{ light: "#587539", dark: "#9ece6a" }}
          />
        </div>
      </main>
    </div>
  );
}
