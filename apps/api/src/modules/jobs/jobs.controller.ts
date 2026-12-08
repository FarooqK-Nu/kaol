import type { Request, Response, NextFunction } from "express";
import type { JobCreateResponse } from "@kaol/shared-types";
import { jobsService, QueueUnavailableError } from "./jobs.service";
import { toJobResponse } from "./jobs.mapper";
import { parseMultipartUpload, UploadError } from "../../middleware/upload.middleware";

const JOB_ID_PATTERN = /^job_[a-f0-9]{32}$/;

const JOB_NOT_FOUND_BODY = {
  error: {
    code: "JOB_NOT_FOUND",
    message: "Job was not found.",
  },
} as const;

export async function createJobHandler(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  try {
    const upload = await parseMultipartUpload(req);
    const job = await jobsService.createJobFromStream({
      originalFilename: upload.originalFilename,
      extension: upload.extension,
      stream: upload.stream,
      done: upload.done,
    });
    // console.log(`job queued: ${JSON.stringify(job)}`);

    const responseBody: JobCreateResponse = {
      jobId: job.id,
      status: "queued",
    };

    res.status(201).json(responseBody);
  } catch (err: unknown) {
    if (err instanceof UploadError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }

    if (err instanceof QueueUnavailableError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }

    // Generic safe error masking internal implementation details
    res.status(500).json({
      error: {
        code: "JOB_CREATION_FAILED",
        message: "Failed to create processing job.",
      },
    });
  }
}

export async function getJobHandler(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  const jobId = typeof req.params.jobId === "string" ? req.params.jobId : "";
  if (!JOB_ID_PATTERN.test(jobId)) {
    res.status(404).json(JOB_NOT_FOUND_BODY);
    return;
  }

  try {
    const job = await jobsService.getJobById(jobId);
    if (!job) {
      res.status(404).json(JOB_NOT_FOUND_BODY);
      return;
    }

    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(toJobResponse(job));
  } catch {
    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Failed to fetch job.",
      },
    });
  }
}
