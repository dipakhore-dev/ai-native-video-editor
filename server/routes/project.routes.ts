import { Router } from "express";
import {
  composeProjectController,
  createProjectController,
  deleteProjectController,
  duplicateProjectController,
  getProjectController,
  listProjectsController,
  saveSubtitlesController,
  saveTimelineController,
  updateProjectController,
} from "../controllers/project.controller.ts";
import { requireAuth } from "../middleware/auth.middleware.ts";
import { createRateLimiter } from "../middleware/rateLimit.middleware.ts";
import { validateBody, validateObjectId } from "../middleware/validate.middleware.ts";
import {
  ComposeProjectSchema,
  CreateProjectSchema,
  UpdateProjectSchema,
  UpdateSubtitlesSchema,
  UpdateTimelineSchema,
} from "../validators/project.validators.ts";

export const projectRouter = Router();

const composeRateLimiter = createRateLimiter({
  name: "project-compose",
  windowMs: 60_000,
  maxRequests: 30,
  message: "Too many project composition requests. Please wait a moment and try again.",
});

projectRouter.use(requireAuth);

projectRouter.get("/", listProjectsController);
projectRouter.post("/", validateBody(CreateProjectSchema), createProjectController);
projectRouter.post(
  "/compose",
  composeRateLimiter,
  validateBody(ComposeProjectSchema),
  composeProjectController
);
projectRouter.get("/:id", validateObjectId("id"), getProjectController);
projectRouter.patch(
  "/:id",
  validateObjectId("id"),
  validateBody(UpdateProjectSchema),
  updateProjectController
);
projectRouter.put(
  "/:id/timeline",
  validateObjectId("id"),
  validateBody(UpdateTimelineSchema),
  saveTimelineController
);
projectRouter.put(
  "/:id/subtitles",
  validateObjectId("id"),
  validateBody(UpdateSubtitlesSchema),
  saveSubtitlesController
);
projectRouter.post("/:id/duplicate", validateObjectId("id"), duplicateProjectController);
projectRouter.delete("/:id", validateObjectId("id"), deleteProjectController);
