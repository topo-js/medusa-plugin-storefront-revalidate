import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { getStorefrontCacheTagsStep } from "./steps/get-storefront-cache-tags";
import { revalidateStorefrontStep } from "./steps/revalidate-storefront";
import type { RevalidateStorefrontWorkflowInput } from "./types";

export const revalidateStorefrontWorkflowId = "revalidate-storefront";

// Tells the storefront which cached data to drop: the tags given, plus the tags
// of the records given. Resolves with the tags sent.
export const revalidateStorefrontWorkflow = createWorkflow(
  revalidateStorefrontWorkflowId,
  (input: RevalidateStorefrontWorkflowInput) => {
    const tags = getStorefrontCacheTagsStep(input);
    const sent = revalidateStorefrontStep({ tags });

    return new WorkflowResponse(sent);
  },
);
