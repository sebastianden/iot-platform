import { Line } from "react-chartjs-2";
import "chart.js/auto";
import "chartjs-adapter-moment";
import { ChartData, ChartOptions, ScriptableContext, defaults } from "chart.js";
import { color } from "chart.js/helpers";
import { useThemeContext } from "./themeContext";
import { geistMono } from "./fonts";

// Canvas text can't use CSS variables, so pass the generated family name
defaults.font.family = geistMono.style.fontFamily;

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
  const { isDarkMode } = useThemeContext();
  const gridColor = isDarkMode ? "#292e42" : "#e1e2e7";
  const tickColor = isDarkMode ? "#9aa5ce" : "#6172b0";

  // Fade the area under the line from the line color to transparent
  const backgroundColor = ({ chart }: ScriptableContext<"line">) => {
    const gradient = chart.ctx.createLinearGradient(0, 0, 0, chart.height);
    const fade = (alpha: number) =>
      color(borderColor).alpha(alpha).rgbString() ?? "transparent";
    gradient.addColorStop(0, fade(0.2));
    gradient.addColorStop(0.5, fade(0.08));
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
        borderWidth: 2,
        pointRadius: 0,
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
    // Points are hidden, so show the tooltip for the nearest x position
    interaction: { mode: "index", intersect: false },
    plugins: {
      // The card heading already names the measurement
      legend: { display: false },
    },
    scales: {
      x: {
        type: "time",
        grid: { display: false },
        border: { display: false },
        ticks: { color: tickColor, maxTicksLimit: 6 },
      },
      y: {
        grid: { color: gridColor },
        border: { display: false, dash: [2, 4] },
        ticks: { color: tickColor, maxTicksLimit: 4 },
      },
    },
  };

  return <Line data={chartData} options={options} />;
};

export default LineChart;
