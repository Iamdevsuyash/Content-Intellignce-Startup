"use client";

import { motion, useReducedMotion } from "framer-motion";
import { BRAND_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

interface AnimatedBrandNameProps {
  className?: string;
  /** Seconds before the first letter appears. */
  delay?: number;
  /** Seconds between one letter and the next. */
  step?: number;
}

/** "AI", the last two letters, in the accent gradient. */
const ACCENT_FROM = BRAND_NAME.length - 2;

/**
 * The brand name written in one letter at a time, each rising into place. Screen readers get the whole name once;
 * people who ask their device for less motion see it at once.
 */
export function AnimatedBrandName({ className, delay = 0, step = 0.07 }: AnimatedBrandNameProps) {
  const still = useReducedMotion();
  return (
    <span className={cn("inline-flex", className)} aria-label={BRAND_NAME} role="img">
      {[...BRAND_NAME].map((letter, i) => (
        <motion.span
          key={i}
          aria-hidden
          data-letter
          className={cn("inline-block", i >= ACCENT_FROM && "text-gradient")}
          initial={still ? false : { opacity: 0, y: "0.4em" }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: delay + i * step }}
        >
          {letter}
        </motion.span>
      ))}
    </span>
  );
}
