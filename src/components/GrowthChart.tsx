import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { formatScientific } from "../lib/formatting";

interface GrowthChartProps {
  growthData: { timestamp: Date; density: number }[];
  measurements: { timestamp: string; measuredCellDensity: number }[];
  maxDensity: number;
  yellowThreshold: number;
  redThreshold: number;
  heightClassName?: string;
}

export default function GrowthChart({
  growthData,
  measurements,
  maxDensity,
  yellowThreshold,
  redThreshold,
  heightClassName = "h-64",
}: GrowthChartProps) {
  const isDarkMode = document.documentElement.getAttribute("data-theme") === "dark";

  // Convert growth data to chart format
  const chartData = growthData.map((point) => ({
    time: point.timestamp.getTime(),
    timeStr: point.timestamp.toLocaleString(),
    theoretical: parseFloat(point.density.toFixed(0)),
  }));

  // Add measurement points to chart
  const measurementMap = new Map<number, number>();
  measurements.forEach((m) => {
    const timestamp = new Date(m.timestamp).getTime();
    measurementMap.set(timestamp, m.measuredCellDensity);
  });

  // Merge measurements into chart data
  const mergedData = chartData.map((point) => ({
    ...point,
    measured: measurementMap.has(point.time) ? measurementMap.get(point.time) : undefined,
  }));

  const allDensities = [
    ...growthData.map((point) => point.density),
    ...measurements.map((measurement) => measurement.measuredCellDensity),
    yellowThreshold,
    redThreshold,
  ].filter((density) => Number.isFinite(density) && density > 0) as number[];

  const minDensity = allDensities.length > 0 ? Math.min(...allDensities) : 1;
  const maxDensityBound = Math.max(maxDensity * 1.2, minDensity * 10);
  const minExponent = Math.max(0, Math.floor(Math.log10(minDensity)));
  const maxExponent = Math.ceil(Math.log10(maxDensityBound));
  const yTicks = Array.from({ length: maxExponent - minExponent + 1 }, (_, index) =>
    Math.pow(10, minExponent + index),
  );

  const formatAxisScientificTick = (value: number): string => {
    if (!Number.isFinite(value) || value <= 0) {
      return "0";
    }
    const exponent = Math.round(Math.log10(value));
    return `1e${exponent}`;
  };

  return (
    <div className={`w-full ${heightClassName} border border-gray-300 rounded bg-white p-2`}>
      {mergedData.length > 0 ? (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={mergedData}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDarkMode ? "#334155" : "#e5e7eb"} />
            <XAxis
              dataKey="timeStr"
              tick={{ fontSize: 10, fill: isDarkMode ? "#cbd5e1" : "#374151" }}
              interval={Math.max(0, Math.floor(mergedData.length / 5))}
            />
            <YAxis
              scale="log"
              domain={[Math.pow(10, minExponent), Math.pow(10, maxExponent)]}
              ticks={yTicks}
              tickFormatter={formatAxisScientificTick}
              label={{
                value: "Cell Density (cells/mL)",
                angle: -90,
                position: "insideLeft",
                style: { fill: isDarkMode ? "#cbd5e1" : "#374151", fontSize: 11 },
              }}
              tick={{ fontSize: 10, fill: isDarkMode ? "#cbd5e1" : "#374151" }}
            />
            <Tooltip
              contentStyle={{
                background: isDarkMode ? "#0f172a" : "#ffffff",
                border: `1px solid ${isDarkMode ? "#334155" : "#d1d5db"}`,
                color: isDarkMode ? "#e2e8f0" : "#111827",
              }}
              formatter={(value: unknown) =>
                typeof value === "number" ? formatScientific(value) : "-"
              }
              labelFormatter={(label) => {
                const point = mergedData.find((p) => p.timeStr === label);
                return point ? point.timeStr : "";
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: isDarkMode ? "#e2e8f0" : "#111827" }} />

            {/* Theoretical growth line */}
            <Line
              type="monotone"
              dataKey="theoretical"
              stroke="#3b82f6"
              dot={false}
              name="Theoretical Growth"
              strokeWidth={2}
              isAnimationActive={false}
            />

            {/* Measured data points */}
            <Line
              type="monotone"
              dataKey="measured"
              stroke="#10b981"
              dot={{ fill: "#10b981", r: 4 }}
              name="Measured Values"
              strokeWidth={0}
              isAnimationActive={false}
            />

            {/* Threshold lines */}
            <Line
              type="step"
              dataKey={() => yellowThreshold}
              stroke="#f59e0b"
              strokeDasharray="5 5"
              dot={false}
              name="Yellow Alert"
              strokeWidth={1}
              isAnimationActive={false}
            />
            <Line
              type="step"
              dataKey={() => redThreshold}
              stroke="#ef4444"
              strokeDasharray="5 5"
              dot={false}
              name="Red Alert"
              strokeWidth={1}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex items-center justify-center h-full text-gray-500 text-sm">
          No growth data available
        </div>
      )}
    </div>
  );
}
