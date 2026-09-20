"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface ScoreRingProps {
  score: number; // 0-100
  size?: number;
  stroke?: number;
  label?: string;
  className?: string;
  showValue?: boolean;
}

export function scoreColor(score: number) {
  if (score >= 80) return "var(--success)";
  if (score >= 65) return "var(--chart-1)";
  if (score >= 50) return "var(--warning)";
  return "var(--destructive)";
}

export function scoreLabel(score: number) {
  if (score >= 80) return "Excellent";
  if (score >= 65) return "Good";
  if (score >= 50) return "Average";
  return "Needs work";
}

export function ScoreRing({ score, size = 96, stroke = 8, label, className, showValue = true }: ScoreRingProps) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const color = scoreColor(clamped);
  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="color-mix(in oklch, var(--foreground) 10%, transparent)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (c * clamped) / 100 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
        />
      </svg>
      {showValue && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-semibold leading-none tabular" style={{ fontSize: size * 0.27 }}>
            {Math.round(clamped)}
          </span>
          {label && <span className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>}
        </div>
      )}
    </div>
  );
}
