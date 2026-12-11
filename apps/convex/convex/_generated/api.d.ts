/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agent_chat from "../agent/chat.js";
import type * as agent_evalCases from "../agent/evalCases.js";
import type * as agent_evalGraders from "../agent/evalGraders.js";
import type * as agent_evals from "../agent/evals.js";
import type * as agent_limits from "../agent/limits.js";
import type * as agent_openai from "../agent/openai.js";
import type * as agent_prompt from "../agent/prompt.js";
import type * as agent_run from "../agent/run.js";
import type * as agent_search from "../agent/search.js";
import type * as agent_tools from "../agent/tools.js";
import type * as crons from "../crons.js";
import type * as perfumes from "../perfumes.js";
import type * as seedPerfumesHelpers from "../seedPerfumesHelpers.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "agent/chat": typeof agent_chat;
  "agent/evalCases": typeof agent_evalCases;
  "agent/evalGraders": typeof agent_evalGraders;
  "agent/evals": typeof agent_evals;
  "agent/limits": typeof agent_limits;
  "agent/openai": typeof agent_openai;
  "agent/prompt": typeof agent_prompt;
  "agent/run": typeof agent_run;
  "agent/search": typeof agent_search;
  "agent/tools": typeof agent_tools;
  crons: typeof crons;
  perfumes: typeof perfumes;
  seedPerfumesHelpers: typeof seedPerfumesHelpers;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
