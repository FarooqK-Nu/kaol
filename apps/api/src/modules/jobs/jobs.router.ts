import { Router } from "express";
import { createJobHandler, getJobHandler } from "./jobs.controller";

export const jobsRouter: Router = Router();

jobsRouter.post("/", createJobHandler);
jobsRouter.get("/:jobId", getJobHandler);
