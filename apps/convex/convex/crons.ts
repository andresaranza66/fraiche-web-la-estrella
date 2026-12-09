import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// 06:00 UTC = 1:00 AM in Colombia, after the daily counters have rolled over.
crons.daily("purge old chat limits", { hourUTC: 6, minuteUTC: 0 }, internal.agent.limits.purgeOld);

export default crons;