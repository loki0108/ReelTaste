import path from "node:path";
import type { FeatureExtractionPipeline } from "@huggingface/transformers";

// Turns each text into a vector; texts with similar meaning get close vectors.
// Tests pass a fake one, so they never download the model
export type Embed = (texts: string[]) => Promise<number[][]>;

let model: Promise<FeatureExtractionPipeline> | undefined;

async function loadModel(): Promise<FeatureExtractionPipeline> {
  // Imported on first use: the library is heavy and most requests don't need it
  const { env, pipeline } = await import("@huggingface/transformers");
  env.cacheDir = path.join(import.meta.dirname, "../../.cache");

  // Full precision: the smaller versions give a text slightly different
  // vectors depending on what else is in its batch
  return pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
    dtype: "fp32",
  });
}

// Runs on this machine; only the first use downloads the model (about 90 MB)
export const embedLocally: Embed = async (texts) => {
  model ??= loadModel().catch((err: unknown) => {
    // Forget a failed download, so the next call tries again
    model = undefined;
    throw err;
  });
  const extract = await model;
  const output = await extract(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
};
