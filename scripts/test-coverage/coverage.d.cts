// Types for coverage.cjs, imported by the Vitest configs (TypeScript).
interface Floors {
  lines: number;
  branches: number;
  functions: number;
  statements: number;
}

export declare function jestCoverage(dir: string): {
  collectCoverageFrom: string[];
  coverageReporters: string[];
  // Absent for a workspace with a DynamoDB Local suite (gated by check-merged.cjs).
  coverageThreshold?: Record<string, Floors>;
};

export declare function vitestCoverage(dir: string): {
  provider: 'v8';
  include: string[];
  exclude: string[];
  reporter: string[];
  thresholds: Record<string, Floors>;
};
