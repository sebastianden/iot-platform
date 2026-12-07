import { Line } from "react-chartjs-2";
import "chart.js/auto";
import "chartjs-adapter-moment";
import { ChartData, ChartOptions, ScriptableContext, defaults } from "chart.js";
import { color } from "chart.js/helpers";

defaults.font.family = "'Geist', sans-serif";

interface DataPoint {
  value: number;
  timestamp: number;
}

interface LineChartProps {
  data: DataPoint[];
  label: string;
  borderColor: string;
}

const LineChart: React.FC<LineChartProps> = ({ data, label, borderColor }) => {
  // Fade the area under the line from the line color to transparent
  const backgroundColor = ({ chart }: ScriptableContext<"line">) => {
    const gradient = chart.ctx.createLinearGradient(0, 0, 0, chart.height);
    const fade = (alpha: number) =>
      color(borderColor).alpha(alpha).rgbString() ?? "transparent";
    gradient.addColorStop(0, fade(0.4));
    gradient.addColorStop(0.5, fade(0.2));
    gradient.addColorStop(1, fade(0));
    return gradient;
  };

  const chartData: ChartData<"line"> = {
    labels: data.map((d) => d.timestamp),
    datasets: [
      {
        label,
        data: data.map((d) => d.value),
        borderColor,
        backgroundColor,
        fill: true,
      },
    ],
  };

  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    // New points start on the x-axis baseline; skipping the x animation makes
    // them rise from the bottom instead of sliding in from the left.
    animations: {
      x: { duration: 0 },
    },
    plugins: {
      legend: {
        position: "bottom",
      },
    },
    scales: {
      x: {
        type: "time",
        time: {
          unit: "day",
        },
      },
    },
  };

  return <Line data={chartData} options={options} />;
};

export default LineChart;
