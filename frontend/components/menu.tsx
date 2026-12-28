import { ReactNode } from "react";
import { useThemeContext } from "./themeContext";

export interface CustomRange {
  from: string; // YYYY-MM-DD, as used by <input type="date">
  to: string;
}

interface menuProps {
  dateRange: string;
  setDateRange: (dateRange: string) => void;
  device: string;
  setDevice: (device: string) => void;
  customRange: CustomRange;
  setCustomRange: (customRange: CustomRange) => void;
  // Milliseconds between the newest reading and when it was fetched
  lastReadingAge: number | null;
  children?: ReactNode;
}

const dateRanges = [
  { value: "lastDay", label: "24h" },
  { value: "lastWeek", label: "7d" },
  { value: "last30Days", label: "30d" },
  { value: "custom", label: "custom" },
];

const devices = [
  { value: "core2", label: "Core2" },
  { value: "esp8266", label: "ESP8266" },
];

// Local calendar date as YYYY-MM-DD
const toDateInput = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const formatAge = (ms: number) => {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
};

// Menu bar text is 13px, but 16px on phones: iOS Safari zooms into inputs with
// smaller text. Keep in sync with the range buttons below and authInfo.tsx
const controlClass =
  "h-9.5 border border-line rounded-lg bg-surface text-base sm:text-[13px] cursor-pointer";

const Menu: React.FC<menuProps> = ({
  dateRange,
  setDateRange,
  device,
  setDevice,
  customRange,
  setCustomRange,
  lastReadingAge,
  children,
}) => {
  const { isDarkMode, toggleTheme } = useThemeContext();
  const deviceLabel = devices.find((d) => d.value === device)?.label ?? device;
  // Green dot only while the device has reported within the last hour
  const isRecent = lastReadingAge !== null && lastReadingAge < 3600000;

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 pt-6 pb-2">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/favicon.svg" alt="" className="size-8" />
        <div className="flex flex-col gap-0.5">
          <h1 className="text-[17px] font-semibold">IoT Platform</h1>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <span
              className={`size-1.5 rounded-full ${isRecent ? "bg-[#9ece6a]" : "bg-muted"}`}
            />
            {deviceLabel} ·{" "}
            {lastReadingAge === null
              ? "no readings in this range"
              : `last reading ${formatAge(lastReadingAge)}`}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="Date range" className="flex gap-1">
          {dateRanges.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={dateRange === value}
              onClick={() => {
                // Start a new custom range at the last 7 days
                if (value === "custom" && !customRange.from) {
                  const now = new Date();
                  setCustomRange({
                    from: toDateInput(new Date(now.getTime() - 6 * 86400000)),
                    to: toDateInput(now),
                  });
                }
                setDateRange(value);
              }}
              className={`h-9 px-3 rounded-lg border font-mono text-base sm:text-[13px] font-medium cursor-pointer ${
                dateRange === value
                  ? "bg-line border-line-strong text-foreground"
                  : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {dateRange === "custom" && (
          <div className="flex w-full sm:w-auto items-center gap-1.5">
            <input
              type="date"
              aria-label="From"
              className={`${controlClass} min-w-0 flex-1 sm:flex-none px-2.5 font-mono`}
              value={customRange.from}
              max={customRange.to || undefined}
              onChange={(event) =>
                setCustomRange({ ...customRange, from: event.target.value })
              }
            />
            <span className="text-muted">–</span>
            <input
              type="date"
              aria-label="To"
              className={`${controlClass} min-w-0 flex-1 sm:flex-none px-2.5 font-mono`}
              value={customRange.to}
              min={customRange.from || undefined}
              onChange={(event) =>
                setCustomRange({ ...customRange, to: event.target.value })
              }
            />
          </div>
        )}
        <select
          aria-label="Device"
          className={`${controlClass} px-2.5`}
          value={device}
          onChange={(event) => setDevice(event.target.value)}
        >
          {devices.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
          onClick={toggleTheme}
          className={`${controlClass} w-9.5 flex items-center justify-center text-muted hover:text-foreground`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {isDarkMode ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </>
            ) : (
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
            )}
          </svg>
        </button>
        {children}
      </div>
    </header>
  );
};

export default Menu;
