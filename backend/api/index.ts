/// <reference path="../src/types/express.d.ts" />
/**
 * Vercel entry point. Vercel runs the Express app as one serverless
 * function; `vercel.json` rewrites every path here. Locally the app still
 * starts through src/server.ts with `app.listen`.
 */
import { createApp } from "../src/app";

export default createApp();
