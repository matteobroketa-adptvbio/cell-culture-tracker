import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { formatScientific } from "../lib/formatting";

interface GrowthChartProps {
  growthData: { timestamp: Date; density: number }[];
  measurements: { timestamp?: string; createdAt: string; measuredCellDensity: number }[];
  maxDensity: number;
  yellowThreshold: number;
  redThreshold: number;
}

export default function GrowthChart({
  growthData,
  measurements,
  maxDensity,
  yellowThreshold,
  redThreshold,
}: GrowthChartProps) {
  // Convert growth data to chart format
  const chartData = growthData.map((point) => ({
    time: point.timestamp.getTime(),
    timeStr: point.timestamp.toLocaleString(),
    theoretical: parseFloat(point.density.toFixed(0)),
  }));

  // Add measurement points to chart
  const measurementMap = new Map<number, number>();
  measurements.forEach((m) => {
    const timestamp = new Date(m.timestamp || m.createdAt).getTime();
    measurementMap.set(timestamp, m.measuredCellDensity);
  });

  // Merge measurements into chart data
  const mergedData = chartData.map((point) => ({
    ...point,
    measured: measurementMap.has(point.time) ? measurementMap.get(point.time) : undefined,
  }));

  // Add threshold lines as data
  const yellowThreshold_ = yellowThreshold;
  const redThreshold_ = redThreshold;

  return (
    <div className="w-full h-64 border border-gray-300 rounded bg-white p-2">
      {mergedData.length > 0 ? (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={mergedData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="timeStr"
              tick={{ fontSize: 10 }}
              interval={Math.max(0, Math.floor(mergedData.length / 5))}
            />
            <YAxis
              scale="log"
              domain={[1, maxDensity * 1.2]}
              label={{ value: "Cell Density (cells/mL)", angle: -90, position: "insideLeft" }}
              tick={{ fontSize: 10 }}
            />
            <Tooltip
              formatter={(value: unknown) =>
                typeof value === "number" ? formatScientific(value) : "-"
              }
              labelFormatter={(label) => {
                const point = mergedData.find((p) => p.timeStr === label);
                return point ? point.timeStr : "";
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />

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
