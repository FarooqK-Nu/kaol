import type {
  AnalyzeRequest,
  JobError,
  JobStatus,
  MlHealth,
  QuranDetectionResult,
} from "@kaol/shared-types";
import type { AnalysisTaskStatus, MlServiceClient } from "./ml-service.client";

export const MOCK_ANALYSIS_STAGES: readonly JobStatus[] = [
  "validating_media",
  "extracting_audio",
  "detecting_speech",
  "transcribing",
  "matching_ayahs",
  "ready_for_review",
];

export interface MockMlServiceClientOptions {
  failAtStage?: JobStatus;
  error?: JobError;
  startAnalysisError?: Error;
  skipStages?: readonly JobStatus[];
}

interface MockJobState {
  stageIndex: number;
  surahHint: number | null;
}

function buildEmptyDetectionResult(jobId: string, surahHint: number | null): QuranDetectionResult {
  return {
    schemaVersion: "2.0",
    jobId,
    asrModel: "mock",
    surahHint,
    media: {
      durationMs: 0,
      width: 1920,
      height: 1080,
      fps: 30,
      container: "mp4",
      videoCodec: "h264",
      audioCodec: "aac",
      sampleRate: 44100,
      channels: 2,
    },
    segments: [],
    diagnostics: {
      speechRegionCount: 0,
      unmatchedRegionCount: 0,
      lowConfidenceSegmentIds: [],
    },
  };
}

export class MockMlServiceClient implements MlServiceClient {
  private readonly jobs = new Map<string, MockJobState>();

  constructor(private readonly options: MockMlServiceClientOptions = {}) {}

  async startAnalysis(req: AnalyzeRequest): Promise<void> {
    if (this.options.startAnalysisError) {
      throw this.options.startAnalysisError;
    }

    if (this.jobs.has(req.jobId)) {
      return;
    }

    this.jobs.set(req.jobId, {
      stageIndex: -1,
      surahHint: req.surahHint,
    });
  }

  async getAnalysisStatus(jobId: string): Promise<AnalysisTaskStatus> {
    const state = this.jobs.get(jobId);
    if (!state) {
      return {
        stage: "failed",
        error: {
          code: "JOB_NOT_FOUND",
          message: `Mock ML job not found: ${jobId}`,
          stage: "queued",
          retryable: false,
        },
      };
    }

    let nextIndex = state.stageIndex + 1;
    while (
      nextIndex < MOCK_ANALYSIS_STAGES.length - 1 &&
      this.options.skipStages?.includes(MOCK_ANALYSIS_STAGES[nextIndex])
    ) {
      nextIndex++;
    }

    const boundedIndex = Math.min(nextIndex, MOCK_ANALYSIS_STAGES.length - 1);
    state.stageIndex = boundedIndex;
    const stage = MOCK_ANALYSIS_STAGES[boundedIndex];

    const failStage = this.options.failAtStage ?? this.options.error?.stage;
    if (failStage && stage === failStage) {
      return {
        stage: "failed",
        error: this.options.error ?? {
          code: "ASR_FAILED",
          message: "Mock ML failure.",
          stage,
          retryable: false,
        },
      };
    }

    if (stage === "ready_for_review") {
      return {
        stage: "ready_for_review",
        result: buildEmptyDetectionResult(jobId, state.surahHint),
      };
    }

    return { stage };
  }

  async health(): Promise<MlHealth> {
    return {
      status: "ok",
      service: "ml-service",
      components: { workspace: true },
    };
  }
}
