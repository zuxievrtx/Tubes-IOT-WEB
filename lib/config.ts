/** Central pipeline configuration. All thresholds used by the processor live here. */
export const PIPELINE_CONFIG = {
  /** Survey area is Tembalang, Semarang (WIB, UTC+7, no DST). */
  timezone: "Asia/Jakarta",
  utcOffsetMin: 7 * 60,

  join: {
    /** Merge consecutive sessions when the gap between last and first fix is below this. */
    maxGapS: 120,
    /** ...and the two fixes are closer than this. */
    maxDistanceM: 50,
    /**
     * Fallback: also merge when the gap distance is physically explainable by the
     * speeds recorded around the gap (implied speed <= factor * max nearby speed).
     * The two sessions in data_1.json are 61.5 m apart over 39 s, so they only merge
     * through this rule. Set to false to apply the 50 m rule strictly.
     */
    kinematicFallback: true,
    kinematicSpeedFactor: 1.5,
    /** Number of points on each side of the gap used to estimate nearby speed. */
    kinematicWindow: 5,
  },

  imputation: {
    /** Max time distance to borrow RH / heat index from a neighbouring valid reading. */
    maxEnvGapMs: 120_000,
  },

  grid: {
    /** Hexagon size measured across flats (= centre-to-centre spacing). */
    cellSizeM: 25,
    /** Only fixes at or below this horizontal accuracy enter the spatial graph. */
    maxAccuracyM: 5.0,
  },

  hotspot: {
    /** Raw (uncorrected) PM2.5 that marks a roadside exposure spike. */
    rawPm25Threshold: 60,
  },

  graph: {
    /** Consecutive fixes further apart than this are not connected in the graph. */
    maxEdgeM: 150,
  },
} as const;

export type PipelineConfig = typeof PIPELINE_CONFIG;
