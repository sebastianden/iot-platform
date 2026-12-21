import React from "react";
import LineChart from "./lineChart";
import { useThemeContext } from "./themeContext";

interface DataPoint {
  value: number;
  timestamp: number;
}

interface DataCardProps {
  data: DataPoint[];
  measurement: string;
  unit: string;
  // Line color in light and dark mode
  color: { light: string; dark: string };
  decimals?: number;
}

const DataCard: React.FC<DataCardProps> = ({
  data,
  measurement,
  unit,
  color,
  decimals = 0,
}) => {
  const { isDarkMode } = useThemeContext();
  const lineColor = isDarkMode ? color.dark : color.light;

  const values = data.map((d) => d.value);
  const format = (value: number | undefined) =>
    value === undefined ? "–" : value.toFixed(decimals);
  const last = format(values.at(-1));
  const min = format(values.length ? Math.min(...values) : undefined);
  const max = format(values.length ? Math.max(...values) : undefined);

  return (
    <section className="card flex flex-col gap-3.5 min-w-0">
      <div className="flex justify-between items-start gap-3">
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-[13px] font-medium text-muted">
            <span
              className="size-2 rounded-xs"
              style={{ backgroundColor: lineColor }}
            />
            {measurement}
          </h2>
          <p className="flex items-baseline gap-1.5">
            <span className="font-mono text-[38px] font-medium tracking-tight leading-none">
              {last}
            </span>
            <span className="text-[15px] text-muted">{unit}</span>
          </p>
        </div>
        <dl className="flex gap-4 font-mono text-xs text-muted text-right">
          <div className="flex flex-col gap-1">
            <dt>min</dt>
            <dd className="text-foreground">{min}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt>max</dt>
            <dd className="text-foreground">{max}</dd>
          </div>
        </dl>
      </div>
      <div className="relative h-44">
        <LineChart
          data={data}
          label={`${measurement} (${unit})`}
          borderColor={lineColor}
        />
      </div>
    </section>
  );
};

export default DataCard;
